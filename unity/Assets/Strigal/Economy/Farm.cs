using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;

namespace Strigal.Economy
{
    public readonly struct CutResult
    {
        public readonly long Grams;
        public readonly bool BagFull, Finished;
        public CutResult(long grams, bool bagFull, bool finished) { Grams = grams; BagFull = bagFull; Finished = finished; }
    }

    public readonly struct Delivery
    {
        public readonly long Grams, Coins, CreditedGrams;
        /// <summary>Сколько планов было выполнено до сдачи и после неё.</summary>
        public readonly long PlansBefore, PlansAfter;
        public Delivery(long grams, long coins, long credited, long plansBefore, long plansAfter)
        { Grams = grams; Coins = coins; CreditedGrams = credited; PlansBefore = plansBefore; PlansAfter = plansAfter; }
    }

    /// <summary>
    /// Ручной цикл фермы. Каждая операция либо проходит целиком, либо ничего не меняет.
    /// Масса: всё срезанное лежит в мешке или уже сдано, при полном мешке срез останавливается.
    /// </summary>
    public sealed class Farm
    {
        const long FullWool = SheepRecord.WoolSegments * (long)SheepRecord.FullSegment;
        public readonly SaveData State;
        public readonly BalanceConfig Balance;
        public readonly Shop Shop;
        readonly Ledger ledger;

        public Farm(SaveData state, BalanceConfig balance)
        {
            State = state;
            Balance = balance;
            ledger = new Ledger(state);
            Shop = new Shop(state, balance);
            state.BalanceVersion = balance.Version;
            AddSheep();
            // сейв до M4 планов не знал: уже набранные закрываются сразу и молча
            balance.Plans.Credit(0, ref state.CreditedGrams, ref state.PlansCompleted);
            // дороги в сейве нет: кто шёл, тот уже дошёл
            foreach (var s in state.Sheep)
            {
                if (s.State == SheepState.Reserved || s.State == SheepState.InTransit) Free(s, SheepState.Returning);
                if (s.State == SheepState.Returning) Arrive(s);
            }
        }

        /// <summary>Довести стадо до купленного числа. Номера не повторяются, новая овца приходит с шерстью.</summary>
        void AddSheep()
        {
            for (var n = 1; State.Sheep.Count < Shop.Value(UpgradeIds.Sheep); n++)
            {
                var id = "sheep_" + n.ToString("000");
                if (State.Sheep.All(s => s.Id != id)) State.Sheep.Add(new SheepRecord(id));
            }
        }

        /// <summary>Купить уровень вместе с тем, что он меняет на ферме.</summary>
        public ShopBlock TryBuy(string id)
        {
            var regrow = RegrowMs;
            var block = Shop.TryBuy(id);
            if (block != ShopBlock.None) return block;
            if (id == UpgradeIds.Sheep) AddSheep();
            // у растущих сохраняется доля отросшего, а не секунды
            if (id == UpgradeIds.Pasture)
                foreach (var s in State.Sheep)
                    if (s.State == SheepState.Growing) s.RegrowMsLeft = s.RegrowMsLeft * RegrowMs / regrow;
            return ShopBlock.None;
        }

        public long PenCapacity => Shop.Value(UpgradeIds.Pen);
        public long RegrowMs => Shop.Level(UpgradeIds.Pasture) == 0 ? Balance.RegrowMs : Math.Min(Balance.RegrowMs, Shop.Value(UpgradeIds.Pasture));

        public const string PlayerOwner = "player";
        /// <summary>Овца, которую позвал или ведёт игрок.</summary>
        public SheepRecord Led => OwnedBy(PlayerOwner);
        public SheepRecord OnTable => OwnedBy(StationIds.Table);
        // вызываются каждый кадр при стаде до 250, поэтому без LINQ и мусора
        SheepRecord OwnedBy(string owner)
        {
            foreach (var s in State.Sheep) if (s.Owner == owner) return s;
            return null;
        }
        public int Count(SheepState state)
        {
            var n = 0;
            foreach (var s in State.Sheep) if (s.State == state) n++;
            return n;
        }
        public long BagCapacityGrams => Shop.Level(UpgradeIds.Bag) == 0 ? Balance.BagCapacityGrams : Math.Max(Balance.BagCapacityGrams, Shop.Value(UpgradeIds.Bag));
        public long BagRoom => Math.Max(0, BagCapacityGrams - State.BagGrams);
        public ToolConfig Tool => Balance.Tools.First(t => t.Id == State.SelectedTool);
        public bool Owns(ToolConfig tool) => State.Tools.Contains(tool.Id);
        static long Bonus(IReadOnlyList<UpgradeLevel> levels, long level) => level == 0 ? 0 : levels[(int)Math.Min(level, levels.Count) - 1].BonusPercent;
        /// <summary>Общие улучшения: действуют на любой инструмент.</summary>
        public long SpeedBonusPercent => Bonus(Balance.SpeedLevels, State.SpeedLevel);
        public long WidthBonusPercent => Bonus(Balance.WidthLevels, State.WidthLevel);
        public long ShearUnitsPerSecond => Tool.UnitsPerSecond * (100 + SpeedBonusPercent) / 100;
        public ShearZone Zone
        {
            get
            {
                var k = (100 + WidthBonusPercent) / 100_000f;
                return new ShearZone(Tool.Comb, Tool.HalfWidthMm * k, Tool.HalfLengthMm * k, Tool.DepthMm / 1000f);
            }
        }

        /// <summary>Действующий план; после последнего — последний.</summary>
        public ProductionPlan Plan => Balance.Plans.Plans[(int)Math.Min(State.PlansCompleted, Balance.Plans.Plans.Count - 1)];
        public bool AllPlansDone => State.PlansCompleted >= Balance.Plans.Plans.Count;

        /// <summary>С овцой на поводке действует улучшение поводка, без неё — обуви.</summary>
        public long WalkBonusPercent => Shop.Value(Led != null ? UpgradeIds.LeadSpeed : UpgradeIds.WalkSpeed);

        public bool TrySelect(ToolConfig tool)
        {
            if (!Owns(tool) || State.SelectedTool == tool.Id) return false;
            State.SelectedTool = tool.Id;
            return true;
        }

        /// <summary>Доля снятой шерсти, 0…1000.</summary>
        public static long ShornPermille(SheepRecord s) => (FullWool - Left(s)) * 1000 / FullWool;
        static long Left(SheepRecord s) { long sum = 0; foreach (var w in s.Wool) sum += w; return sum; }
        public long GrowthPermille(SheepRecord s) => s.State == SheepState.Growing ? 1000 - Math.Min(1000, s.RegrowMsLeft * 1000 / RegrowMs) : 1000;
        /// <summary>Сколько шерсти видно издали, 0…1000: отрастание или остаток после неполной стрижки.</summary>
        public long WoolPermille(SheepRecord s) => s.State == SheepState.Growing ? GrowthPermille(s) : 1000 - ShornPermille(s);

        public bool TryTake(SheepRecord s)
        {
            if (s.State != SheepState.ReadyNormal || Led != null) return false;
            s.State = SheepState.Reserved;
            s.Owner = PlayerOwner;
            return true;
        }

        /// <summary>Овца подошла к игроку и дальше идёт за ним.</summary>
        public bool TryLead(SheepRecord s)
        {
            if (s.State != SheepState.Reserved) return false;
            s.State = SheepState.InTransit;
            return true;
        }

        static void Free(SheepRecord s, SheepState next) { s.State = next; s.Owner = ""; }

        /// <summary>Отпустить овцу, не ставя на стол: она уходит в загон.</summary>
        public bool TryRelease(SheepRecord s)
        {
            if (s.State != SheepState.Reserved && s.State != SheepState.InTransit) return false;
            Free(s, SheepState.Returning);
            return true;
        }

        public bool TryPlace()
        {
            var s = Led;
            if (s == null || s.State != SheepState.InTransit || OnTable != null) return false;
            s.State = SheepState.OnStation;
            s.Owner = StationIds.Table;
            return true;
        }

        /// <summary>Срез на столе. units — сколько единиц шерсти инструмент снимает за этот шаг.</summary>
        public CutResult Cut(IReadOnlyList<int> segments, long units)
        {
            if (units < 0) throw new ArgumentOutOfRangeException(nameof(units));
            var s = OnTable;
            if (s == null) return default;
            var yield = Math.Max(Balance.SheepYieldGrams, s.GramsTaken);
            long cutBefore = FullWool - s.Wool.Sum(), room = BagRoom;
            // граммы считаются от общей доли среза, поэтому сумма шагов всегда даёт ровно yield
            var cutLimit = ((s.GramsTaken + room + 1) * FullWool - 1) / yield;
            var budget = room == 0 ? 0 : Math.Min(units, Math.Max(0, cutLimit - cutBefore));
            var cut = cutBefore;
            // сначала самые короткие: остаток их доли переходит остальным
            var order = segments.OrderBy(x => s.Wool[x]).ToArray();
            for (var left = order.Length; left > 0 && budget > 0; left--)
            {
                var i = order[order.Length - left];
                var take = (int)Math.Min(s.Wool[i], (budget + left - 1) / left);
                s.Wool[i] -= take;
                cut += take;
                budget -= take;
            }
            var grams = Math.Max(0, cut * yield / FullWool - s.GramsTaken);

            var finished = cut * 1000 >= FullWool * Balance.CompletionPermille && yield - s.GramsTaken <= room;
            if (finished)
            {
                grams = yield - s.GramsTaken;
                Array.Clear(s.Wool, 0, s.Wool.Length);
                Free(s, SheepState.Returning);
            }
            s.GramsTaken += grams;
            State.BagGrams += grams;
            return new CutResult(grams, !finished && (BagRoom == 0 || cut >= cutLimit), finished);
        }

        /// <summary>Овца дошла до загона.</summary>
        public void Arrive(SheepRecord s)
        {
            if (s.State != SheepState.Returning) return;
            if (s.Wool.Sum() > 0) { s.State = SheepState.ReadyNormal; return; }
            s.State = SheepState.Growing;
            s.RegrowMsLeft = RegrowMs;
        }

        /// <returns>Сколько овец обросло за это время.</returns>
        public int Tick(long ms)
        {
            var grown = 0;
            if (ms < 0) throw new ArgumentOutOfRangeException(nameof(ms));
            foreach (var s in State.Sheep)
            {
                if (s.State != SheepState.Growing) continue;
                s.RegrowMsLeft = Math.Max(0, s.RegrowMsLeft - ms);
                if (s.RegrowMsLeft == 0) { s.Regrow(); grown++; }
            }
            return grown;
        }

        /// <summary>Сдать весь мешок. Второй вызов подряд ничего не начисляет.</summary>
        public Delivery Deliver()
        {
            long grams = State.BagGrams, before = State.Coins, credited = State.CreditedGrams, plans = State.PlansCompleted;
            if (grams == 0) return default;
            ledger.Deliver(grams, Balance.PriceCoinsPerKg, Balance.Plans);
            State.BagGrams = 0;
            return new Delivery(grams, State.Coins - before, State.CreditedGrams - credited, plans, State.PlansCompleted);
        }
    }
}
