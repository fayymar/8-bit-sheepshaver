using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Simulation
{
    /// <summary>Одно прохождение. Событийная модель: овца всегда ровно в одном месте, шерсть учитывается от среза до приёмки.</summary>
    sealed class World
    {
        enum S : byte { Growing, Ready, Gold, Moving, Busy, Returning }
        enum E : byte { Grown, Home, Player, Fed, Shorn, SelfBack, Loader, Belt, Sample }

        sealed class Station { public bool Auto; public int Sheep = -1, Waiting = -1, Coming = -1; public bool Walking; public long Wool; }

        const double SampleS = 10, Limit = 24 * 3600;
        readonly BalanceConfig b;
        readonly Profile p;
        readonly Rng rng;
        readonly SaveData state = new SaveData();
        readonly Shop shop;
        readonly Ledger ledger;
        readonly PriorityQueue<(E, int, long), (double, long)> queue = new PriorityQueue<(E, int, long), (double, long)>();
        readonly List<S> sheep = new List<S>();
        readonly Queue<int> ready = new Queue<int>(), gold = new Queue<int>();
        readonly List<Station> stations = new List<Station>();
        readonly Result r;
        Rates rates;
        double now, nextBelt, lastBuy;
        long order, bag, wool, cut, belt, delivered;
        int busyDrovers, busyLoaders;
        bool beltBusy;
        string target;
        // учёт по этапам
        readonly double[] normal = new double[6], golden = new double[6], auto = new double[6], stageStart = new double[6];
        readonly Dictionary<string, int>[] necks = Enumerable.Range(0, 6).Select(_ => new Dictionary<string, int>()).ToArray();
        double readySum; int samples;

        public World(BalanceConfig b, Profile p, ulong seed)
        {
            this.b = b;
            this.p = p;
            rng = new Rng(seed);
            shop = new Shop(state, b, everything: true);
            ledger = new Ledger(state);
            r = new Result { Profile = p.Id, Seed = seed };
        }

        int Stage => (int)Math.Min(5, state.PlansCompleted);
        void At(double delay, E e, int i = 0, long x = 0) => queue.Enqueue((e, i, x), (now + Math.Max(0, delay), order++));

        public Result Run()
        {
            Refresh();
            At(0, E.Player);
            At(SampleS, E.Sample);
            while (now < Limit && state.PlansCompleted < b.Plans.Plans.Count && queue.TryDequeue(out var e, out var at))
            {
                now = at.Item1;
                Handle(e.Item1, e.Item2, e.Item3);
            }
            if (cut != bag + wool + belt + inHands + delivered) throw new InvalidOperationException("mass is not conserved");
            if (delivered != state.FactGrams) throw new InvalidOperationException("delivered mass differs from the ledger");
            r.Finished = state.PlansCompleted >= b.Plans.Plans.Count;
            r.TotalS = now;
            CloseStage();
            r.FactGrams = delivered;
            r.Earned = (delivered * b.PriceCoinsPerKg) / 1000;
            r.Left = state.Coins;
            r.Spent = r.Purchases.Sum(x => x.Cost);
            if (r.Earned != r.Left + r.Spent) throw new InvalidOperationException("coins are not conserved");
            if (now - lastBuy > r.LongestGapS) { r.LongestGapS = now - lastBuy; r.LongestGapAtS = lastBuy; }
            foreach (var n in b.Catalog.Nodes)
                for (var l = shop.Level(n.Id); l < n.Levels.Count; l++) { r.Unsold++; r.UnsoldCost += n.Levels[(int)l].CostCoins; }
            r.MeanReady = readySum / Math.Max(1, samples);
            return r;
        }

        long inHands; // у грузчиков и подмастерьев в пути

        void Handle(E e, int i, long x)
        {
            switch (e)
            {
                case E.Grown:
                    Become(i, S.Growing, S.Ready);
                    if (rates.GoldChance > 0 && rng.Unit() < rates.GoldChance && (Assume.GoldWaitingMax == 0 || gold.Count < Assume.GoldWaitingMax))
                    { sheep[i] = S.Gold; gold.Enqueue(i); r.PeakGold = Math.Max(r.PeakGold, gold.Count); }
                    else ready.Enqueue(i);
                    Feed();
                    break;
                case E.Home:
                    Become(i, S.Returning, S.Growing);
                    At(rates.RegrowS, E.Grown, i);
                    break;
                case E.Player: Player(); break;
                case E.Fed:
                {
                    var st = stations[i];
                    if (x == 1) busyDrovers--;
                    if (x == 2) st.Walking = false;
                    st.Waiting = st.Coming;
                    st.Coming = -1;
                    Start(i);
                    Feed();
                    break;
                }
                case E.Shorn:
                {
                    var st = stations[i];
                    Become(st.Sheep, S.Busy, S.Returning);
                    At(Assume.ReturnS, E.Home, st.Sheep);
                    st.Sheep = -1;
                    st.Wool += b.SheepYieldGrams;
                    wool += b.SheepYieldGrams;
                    cut += b.SheepYieldGrams;
                    r.AutoShears++;
                    auto[Stage] += b.SheepYieldGrams;
                    Collect();
                    Start(i);
                    Feed();
                    break;
                }
                case E.SelfBack:
                    stations[i].Walking = false;
                    Arrive(x);
                    Start(i);
                    Feed();
                    break;
                case E.Loader:
                    busyLoaders--;
                    Arrive(x);
                    Collect();
                    break;
                case E.Belt:
                    beltBusy = false;
                    belt -= x;
                    Deliver(x);
                    Collect();
                    break;
                case E.Sample:
                    Sample();
                    At(SampleS, E.Sample);
                    break;
            }
        }

        void Become(int i, S from, S to)
        {
            if (sheep[i] != from) throw new InvalidOperationException("sheep " + i + " is " + sheep[i] + ", not " + from);
            sheep[i] = to;
        }

        void Refresh()
        {
            rates = new Rates(shop, b, p);
            while (sheep.Count < rates.Sheep) { sheep.Add(S.Ready); ready.Enqueue(sheep.Count - 1); }
            while (stations.Count(s => !s.Auto) < rates.Apprentices) stations.Add(new Station());
            while (stations.Count(s => s.Auto) < rates.Autos) stations.Add(new Station { Auto = true });
            Feed();
            Collect();
        }

        // ---- автоматическая цепочка

        void Feed()
        {
            for (var pass = 0; pass < 2; pass++)
                for (var i = 0; i < stations.Count && ready.Count > 0; i++)
                {
                    var st = stations[i];
                    if (st.Coming >= 0 || st.Waiting >= 0 || st.Walking || pass == 0 && st.Sheep >= 0) continue;
                    // сначала пустые станции, потом запас в одну овцу для занятых
                    double delay;
                    long by = 0;
                    // лента в игре идёт только к автостанциям, погонщики с ней остаются у подмастерьев
                    if (st.Auto && rates.FeedConveyor > 0 && nextBelt <= now + 2) { nextBelt = Math.Max(now, nextBelt) + 60 / rates.FeedConveyor; delay = nextBelt - now + Assume.ConveyorTransitS; }
                    else if (st.Auto && rates.FeedConveyor > 0) continue;
                    else if (busyDrovers < rates.Drovers) { busyDrovers++; by = 1; delay = rates.DroverS * rng.Spread(0.15); }
                    else if (!st.Auto && st.Sheep < 0) { st.Walking = true; by = 2; delay = Assume.SelfFetchS * rng.Spread(0.15); }
                    else continue;
                    var s = ready.Dequeue();
                    Become(s, S.Ready, S.Moving);
                    st.Coming = s;
                    At(delay, E.Fed, i, by);
                }
        }

        void Start(int i)
        {
            var st = stations[i];
            if (st.Sheep >= 0 || st.Walking) return;
            if (st.Wool + b.SheepYieldGrams > rates.Container)
            {
                // контейнер полон: подмастерье без грузчика несёт сам, остальные ждут выгрузки
                if (!st.Auto && rates.Loaders == 0 && rates.WoolConveyor == 0)
                {
                    st.Walking = true;
                    wool -= st.Wool; inHands += st.Wool;
                    At(Assume.SelfDeliverS, E.SelfBack, i, st.Wool);
                    st.Wool = 0;
                }
                return;
            }
            if (st.Waiting < 0) return;
            st.Sheep = st.Waiting;
            st.Waiting = -1;
            Become(st.Sheep, S.Moving, S.Busy);
            At((st.Auto ? rates.AutoS : rates.ApprenticeS) * rng.Spread(0.1), E.Shorn, i);
        }

        void Collect()
        {
            if (rates.WoolConveyor > 0 && !beltBusy && wool > 0)
            {
                // лента забирает то, что успевает за 5 секунд
                var limit = (long)(rates.WoolConveyor * 1000 / 12);
                long taken = 0;
                foreach (var st in stations.OrderByDescending(s => s.Wool))
                {
                    var part = Math.Min(st.Wool, limit - taken);
                    if (part <= 0) break;
                    st.Wool -= part;
                    taken += part;
                }
                wool -= taken; belt += taken;
                beltBusy = true;
                At(5, E.Belt, 0, taken);
                for (var i = 0; i < stations.Count; i++) Start(i);
            }
            while (busyLoaders < rates.Loaders)
            {
                var st = stations.OrderByDescending(s => s.Wool).FirstOrDefault();
                if (st == null || st.Wool * 2 < Math.Min(rates.Container, rates.LoaderCapacity)) break;
                var take = Math.Min(st.Wool, rates.LoaderCapacity);
                st.Wool -= take;
                wool -= take; inHands += take;
                busyLoaders++;
                At(Assume.LoaderTripS * rng.Spread(0.15), E.Loader, 0, take);
                Start(stations.IndexOf(st));
            }
        }

        void Arrive(long grams) { inHands -= grams; Deliver(grams); }

        void Deliver(long grams)
        {
            if (grams == 0) return;
            var before = state.PlansCompleted;
            ledger.Deliver(grams, b.PriceCoinsPerKg, b.Plans);
            delivered += grams;
            for (var i = before; i < state.PlansCompleted; i++)
            {
                r.PlanS[i] = now;
                if (i < 5) { var keep = state.PlansCompleted; state.PlansCompleted = i; CloseStage(); state.PlansCompleted = keep; stageStart[i + 1] = now; }
                target = null;
            }
        }

        void CloseStage()
        {
            var i = Stage;
            var all = normal[i] + golden[i] + auto[i];
            var minutes = (now - stageStart[i]) / 60;
            if (all <= 0 || minutes <= 0) return;
            r.StageIncome[i] = all / 1000 * b.PriceCoinsPerKg / minutes;
            r.StageGoldShare[i] = golden[i] / all;
            r.StageAutoShare[i] = auto[i] / all;
            r.StageNeck[i] = necks[i].OrderByDescending(x => x.Value).Select(x => x.Key + " " + x.Value * 100 / necks[i].Values.Sum() + "%").FirstOrDefault() ?? "-";
        }

        // ---- игрок

        void Player()
        {
            if (p.Idle > 0 && rng.Unit() < 0.25)
            {
                // пауза: письма, осмотр. В среднем занимает долю Idle
                var pause = p.Idle / (1 - p.Idle) * 4 * 20 * rng.Unit() * 2;
                At(pause, E.Player);
                return;
            }
            if (bag > 0 && (rates.Bag - bag < b.SheepYieldGrams || ready.Count == 0 && gold.Count == 0))
            {
                At(rates.IntakeS * 2 * rng.Spread(0.2), E.Player);
                var g = bag; bag = 0; Deliver(g);
                return;
            }
            if (Buy()) { At(rates.ShopS * 2 * rng.Spread(0.2), E.Player); return; }
            if (gold.Count > 0 && p.GoldCare > 0 && rng.Unit() < p.GoldCare)
            {
                var s = gold.Dequeue();
                Become(s, S.Gold, S.Returning);
                var grams = b.SheepYieldGrams * b.GoldYieldFactor;
                // мешок может наполниться посреди золотой овцы: лишние рейсы к приёмке
                double time = rates.GoldFetchS + rates.ShearS;
                cut += grams;
                golden[Stage] += grams;
                r.GoldShears++;
                var left = grams;
                while (left > 0)
                {
                    var part = Math.Min(left, rates.Bag - bag);
                    bag += part; left -= part;
                    if (left <= 0) break;
                    time += rates.IntakeS * 2;
                    var g = bag; bag = 0; Deliver(g);
                }
                At(time + Assume.ReturnS, E.Home, s);
                At(time * rng.Spread(0.15), E.Player);
                return;
            }
            if (ready.Count > 0 && rates.Bag - bag >= b.SheepYieldGrams && rng.Unit() < rates.ManualShare)
            {
                var s = ready.Dequeue();
                Become(s, S.Ready, S.Returning);
                var time = (rates.FetchS + rates.ShearS) * rng.Spread(0.15);
                bag += b.SheepYieldGrams;
                cut += b.SheepYieldGrams;
                normal[Stage] += b.SheepYieldGrams;
                r.ManualShears++;
                At(time + Assume.ReturnS, E.Home, s);
                At(time, E.Player);
                return;
            }
            At(ready.Count == 0 ? Assume.PlayerCheckS : rates.FetchS + rates.ShearS, E.Player);
        }

        bool Buy()
        {
            var any = false;
            for (var guard = 0; guard < 60; guard++)
            {
                if (target == null || shop.Check(target) != ShopBlock.None && shop.Check(target) != ShopBlock.Coins) target = Choose();
                if (target == null || shop.Check(target) != ShopBlock.None) break;
                var level = shop.Level(target);
                var cost = b.Catalog[target].Levels[(int)level].CostCoins;
                var record = new Purchase { Id = target, Level = level + 1, Cost = cost, AtS = now, BeforeRate = rates.CoinsPerMinute() };
                record.AffordMin = record.BeforeRate > 0 ? cost / record.BeforeRate : -1;
                if (shop.TryBuy(target) != ShopBlock.None) throw new InvalidOperationException("checked purchase refused");
                Refresh();
                record.AfterRate = rates.CoinsPerMinute();
                r.Purchases.Add(record);
                if (r.Purchases.Count == 1) r.FirstPurchaseS = now;
                else if (now - lastBuy > r.LongestGapS) { r.LongestGapS = now - lastBuy; r.LongestGapAtS = lastBuy; }
                lastBuy = now;
                if (target == UpgradeIds.Apprentices && r.FirstWorkerS < 0) r.FirstWorkerS = now;
                if (r.FullAutoS < 0 && rates.Autos > 0 && rates.FeedConveyor > 0 && rates.WoolConveyor > 0) r.FullAutoS = now;
                target = null;
                any = true;
            }
            return any;
        }

        string Choose()
        {
            string best = null;
            var bestScore = double.MaxValue;
            var rate = rates.CoinsPerMinute();
            foreach (var n in b.Catalog.Nodes)
            {
                if (!p.Dog && n.Category == "pet") continue;
                var block = shop.Check(n.Id);
                if (block != ShopBlock.None && block != ShopBlock.Coins) continue;
                double cost = n.Levels[(int)shop.Level(n.Id)].CostCoins;
                double score;
                if (p.Policy == Policy.Payback)
                {
                    // удобство без прироста дохода всё же чего-то стоит: иначе его не купили бы никогда
                    var gain = new Rates(shop, b, p, n.Id).CoinsPerMinute() - rate;
                    score = cost / rate + cost / Math.Max(gain, rate * 0.004);
                    if (n.Category == "automation") score /= p.AutomationBias;
                }
                else
                {
                    score = cost;
                    if (p.Policy == Policy.ToolsFirst) score *= n.Category == "tools" ? 0.4 : n.Category == "herd" ? 0.8 : 1.5;
                }
                score *= Math.Exp((rng.Unit() * 2 - 1) * p.Noise);
                if (score < bestScore) { bestScore = score; best = n.Id; }
            }
            return best;
        }

        void Sample()
        {
            samples++;
            readySum += ready.Count;
            r.PeakReady = Math.Max(r.PeakReady, ready.Count);
            string neck;
            if (stations.Count == 0) neck = ready.Count == 0 ? "стадо" : "игрок";
            else if (ready.Count <= stations.Count / 4) neck = "стадо";
            else if (stations.Count(s => s.Sheep < 0 && s.Wool + b.SheepYieldGrams > rates.Container) * 3 > stations.Count) neck = "вывоз";
            else if (stations.Count(s => s.Sheep < 0 && s.Waiting < 0) * 3 > stations.Count) neck = "подача";
            else neck = "станции";
            var d = necks[Stage];
            d[neck] = d.TryGetValue(neck, out var c) ? c + 1 : 1;
        }
    }
}
