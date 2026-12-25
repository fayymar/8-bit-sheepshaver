using System;
using System.Linq;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Почему покупка закрыта. Проверяется в этом порядке, показывается первая причина.</summary>
    public enum ShopBlock { None, SoldOut, NotReady, Plan, Requirement, PenFull, Coins }

    /// <summary>Покупки из каталога: проверка всех условий и неделимая покупка одного уровня.</summary>
    public sealed class Shop
    {
        readonly SaveData state;
        readonly BalanceConfig balance;
        readonly Ledger ledger;
        readonly bool everything;

        /// <param name="everything">Для симулятора: считать, что все будущие системы уже работают.</param>
        public Shop(SaveData state, BalanceConfig balance, bool everything = false)
        {
            this.state = state;
            this.balance = balance;
            this.everything = everything;
            ledger = new Ledger(state);
        }

        public long PlanNumber => Math.Min(state.PlansCompleted + 1, balance.Plans.Plans.Count);

        public long Level(string id) =>
            id == UpgradeIds.ShearSpeed ? state.SpeedLevel
            : id == UpgradeIds.ShearWidth ? state.WidthLevel
            : ToolIds.All.Contains(id) ? state.Tools.Contains(id) ? 1 : 0
            : state.Upgrades.TryGetValue(id, out var level) ? level : 0;

        public long Value(string id) => balance.Catalog[id].ValueAt(Level(id));

        public ShopBlock Check(string id)
        {
            var node = balance.Catalog[id];
            var level = Level(id);
            if (level >= node.Levels.Count) return ShopBlock.SoldOut;
            if (!node.Available && !everything) return ShopBlock.NotReady;
            var next = node.Levels[(int)level];
            if (next.Plan > PlanNumber) return ShopBlock.Plan;
            if (MissingRequirement(id) != null) return ShopBlock.Requirement;
            if (id == UpgradeIds.Sheep && next.Value > Value(UpgradeIds.Pen)) return ShopBlock.PenFull;
            return next.CostCoins > state.Coins ? ShopBlock.Coins : ShopBlock.None;
        }

        public Requirement? MissingRequirement(string id)
        {
            foreach (var q in balance.Catalog[id].Requires) if (Level(q.Id) < q.Level) return q;
            return null;
        }

        /// <summary>Купить следующий уровень. При отказе ничего не меняется.</summary>
        public ShopBlock TryBuy(string id)
        {
            var block = Check(id);
            if (block != ShopBlock.None) return block;
            var level = Level(id);
            if (!ledger.TrySpend(balance.Catalog[id].Levels[(int)level].CostCoins)) return ShopBlock.Coins;
            if (id == UpgradeIds.ShearSpeed) state.SpeedLevel++;
            else if (id == UpgradeIds.ShearWidth) state.WidthLevel++;
            else if (ToolIds.All.Contains(id)) state.Tools.Add(id);
            else state.Upgrades[id] = level + 1;
            return ShopBlock.None;
        }
    }
}
