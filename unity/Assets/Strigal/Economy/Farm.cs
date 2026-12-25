using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Три ряда временного магазина. Внутри ряда покупки идут по порядку.</summary>
    public enum ShopLine { Speed, Width, Tool }

    /// <summary>Следующая покупка в ряду.</summary>
    public readonly struct Offer
    {
        public readonly ShopLine Line;
        /// <summary>Всё в ряду куплено.</summary>
        public readonly bool SoldOut;
        public readonly long Cost, BonusNow, BonusNext;
        public readonly ToolConfig Tool;
        public Offer(ShopLine line, bool soldOut, long cost, long bonusNow, long bonusNext, ToolConfig tool)
        { Line = line; SoldOut = soldOut; Cost = cost; BonusNow = bonusNow; BonusNext = bonusNext; Tool = tool; }
    }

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
        readonly Ledger ledger;

        public Farm(SaveData state, BalanceConfig balance)
        {
            State = state;
            Balance = balance;
            ledger = new Ledger(state);
            state.BalanceVersion = balance.Version;
            for (var n = 1; state.Sheep.Count < balance.SheepCount; n++)
            {
                var id = "sheep_" + n.ToString("000");
                if (state.Sheep.All(s => s.Id != id)) state.Sheep.Add(new SheepRecord(id));
            }
            // сейв до M4 планов не знал: уже набранные закрываются сразу и молча
            balance.Plans.Credit(0, ref state.CreditedGrams, ref state.PlansCompleted);
            // дороги в сейве нет: кто шёл, тот уже дошёл
            foreach (var s in state.Sheep)
            {
                if (s.State == SheepState.Reserved || s.State == SheepState.InTransit) Free(s, SheepState.Returning);
                if (s.State == SheepState.Returning) Arrive(s);
            }
        }

        public const string PlayerOwner = "player";
        /// <summary>Овца, которую позвал или ведёт игрок.</summary>
        public SheepRecord Led => State.Sheep.FirstOrDefault(s => s.Owner == PlayerOwner);
        public SheepRecord OnTable => State.Sheep.FirstOrDefault(s => s.Owner == StationIds.Table);
        public int Count(SheepState state) => State.Sheep.Count(s => s.State == state);
        public long BagRoom => Math.Max(0, Balance.BagCapacityGrams - State.BagGrams);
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

        public bool TrySelect(ToolConfig tool)
        {
            if (!Owns(tool) || State.SelectedTool == tool.Id) return false;
            State.SelectedTool = tool.Id;
            return true;
        }

        /// <summary>Доля снятой шерсти, 0…1000.</summary>
        public static long ShornPermille(SheepRecord s) => (FullWool - s.Wool.Sum()) * 1000 / FullWool;
        public long GrowthPermille(SheepRecord s) => s.State == SheepState.Growing ? 1000 - s.RegrowMsLeft * 1000 / Balance.RegrowMs : 1000;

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
            s.RegrowMsLeft = Balance.RegrowMs;
        }

        public void Tick(long ms)
        {
            if (ms < 0) throw new ArgumentOutOfRangeException(nameof(ms));
            foreach (var s in State.Sheep)
            {
                if (s.State != SheepState.Growing) continue;
                s.RegrowMsLeft = Math.Max(0, s.RegrowMsLeft - ms);
                if (s.RegrowMsLeft == 0) s.Regrow();
            }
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

        public Offer Next(ShopLine line)
        {
            if (line == ShopLine.Tool)
            {
                var tool = Balance.Tools.FirstOrDefault(t => !Owns(t));
                return new Offer(line, tool == null, tool?.CostCoins ?? 0, 0, 0, tool);
            }
            var levels = line == ShopLine.Speed ? Balance.SpeedLevels : Balance.WidthLevels;
            var level = line == ShopLine.Speed ? State.SpeedLevel : State.WidthLevel;
            var soldOut = level >= levels.Count;
            var next = soldOut ? default : levels[(int)level];
            return new Offer(line, soldOut, next.CostCoins, Bonus(levels, level), next.BonusPercent, null);
        }

        /// <summary>Купить следующее в ряду. При отказе ничего не меняется.</summary>
        public bool TryBuy(ShopLine line)
        {
            var offer = Next(line);
            if (offer.SoldOut || !ledger.TrySpend(offer.Cost)) return false;
            if (line == ShopLine.Speed) State.SpeedLevel++;
            else if (line == ShopLine.Width) State.WidthLevel++;
            else State.Tools.Add(offer.Tool.Id);
            return true;
        }
    }
}
