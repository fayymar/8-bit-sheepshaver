using Strigal.Economy;
using Strigal.Gameplay;

namespace Strigal.World
{
    /// <summary>Временный прилавок M2 с одной покупкой. Настоящий магазин — M5.</summary>
    public sealed class ShopCounter : Station
    {
        public GameRoot root;
        BalanceConfig Balance => root.Farm.Balance;
        public override string PromptKey => Key(root.Farm.SharpShears ? "owned" : "buy");
        public override object[] PromptArgs => new object[] { Balance.SharpShearsCostCoins, Balance.SharpShearsBonusPercent, root.Data.Coins };
        public override bool PromptIsAction => !root.Farm.SharpShears;

        public override string Use(PlayerController player)
        {
            if (root.Farm.SharpShears) return Key("owned");
            if (!root.Farm.TryBuySharpShears()) return Key("used");
            root.Save();
            return Key("bought");
        }
    }
}
