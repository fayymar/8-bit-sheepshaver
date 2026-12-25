using System;
using System.Collections.Generic;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Числа баланса из balance.json. Все они кандидаты до M4, единицы указаны в именах.</summary>
    public sealed class BalanceConfig
    {
        public readonly string Version;
        public readonly long SheepCount, SheepYieldGrams, RegrowMs, CompletionPermille, ShearUnitsPerSecond, ShearRadiusMm,
            BagCapacityGrams, PriceCoinsPerKg, CreditFactor, SharpShearsCostCoins, SharpShearsBonusPercent;

        BalanceConfig(Dictionary<string, object> m)
        {
            var used = new HashSet<string> { "balanceVersion", "status" };
            long Positive(string key, long max = long.MaxValue)
            {
                used.Add(key);
                if (!m.TryGetValue(key, out var v) || !(v is long n) || n <= 0 || n > max) throw new FormatException("balance: bad " + key);
                return n;
            }
            Version = m.TryGetValue("balanceVersion", out var ver) && ver is string s && s != "" ? s : throw new FormatException("balance: bad balanceVersion");
            SheepCount = Positive("sheepCount", 250);
            SheepYieldGrams = Positive("sheepYieldGrams", 1_000_000);
            RegrowMs = Positive("regrowMs", 3_600_000);
            CompletionPermille = Positive("completionPermille", 1000);
            ShearUnitsPerSecond = Positive("shearUnitsPerSecond", 1_000_000);
            ShearRadiusMm = Positive("shearRadiusMm", 1000);
            BagCapacityGrams = Positive("bagCapacityGrams");
            PriceCoinsPerKg = Positive("priceCoinsPerKg");
            CreditFactor = Positive("creditFactor");
            SharpShearsCostCoins = Positive("sharpShearsCostCoins");
            SharpShearsBonusPercent = Positive("sharpShearsBonusPercent", 1000);
            foreach (var key in m.Keys) if (!used.Contains(key)) throw new FormatException("balance: unknown " + key);
        }

        public static BalanceConfig Parse(string json) =>
            new BalanceConfig(MiniJson.Parse(json) as Dictionary<string, object> ?? throw new FormatException("balance: not an object"));
    }
}
