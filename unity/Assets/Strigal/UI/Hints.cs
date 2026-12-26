using System.Linq;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.UI
{
    /// <summary>Подсказки первого цикла. Следуют из состояния фермы, поэтому не сбиваются после загрузки и сами кончаются с первой покупкой.</summary>
    public static class Hints
    {
        public static bool Finished(Farm f) => f.State.SpeedLevel + f.State.WidthLevel > 0 || f.State.Upgrades.Count > 0 || f.State.Tools.Count > 1;

        /// <returns>Ключ строки или null, если подсказывать нечего.</returns>
        public static string Current(Farm f)
        {
            if (Finished(f)) return null;
            if (f.OnTable != null) return f.BagRoom == 0 ? "hint.deliver" : "hint.shear";
            if (f.Led != null) return "hint.table";
            if (f.State.BagGrams > 0 && f.BagRoom < f.Balance.SheepYieldGrams) return "hint.deliver";
            if (f.Balance.Catalog.Nodes.Any(n => f.Shop.Check(n.Id) == ShopBlock.None)) return "hint.shop";
            if (f.Count(SheepState.ReadyNormal) > 0) return "hint.pen";
            return f.State.BagGrams > 0 ? "hint.deliver" : "hint.wait";
        }
    }
}
