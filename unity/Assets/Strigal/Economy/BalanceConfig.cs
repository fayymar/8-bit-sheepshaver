using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Строгое чтение объекта конфига: только известные ключи, целые числа в границах.</summary>
    sealed class ConfigReader
    {
        readonly Dictionary<string, object> map;
        readonly HashSet<string> used = new HashSet<string>();
        public ConfigReader(object o) { map = o as Dictionary<string, object> ?? throw new FormatException("balance: not an object"); }

        object Take(string key) { used.Add(key); return map.TryGetValue(key, out var v) ? v : throw new FormatException("balance: no " + key); }
        public long Number(string key, long max = long.MaxValue, long min = 1) =>
            Take(key) is long n && n >= min && n <= max ? n : throw new FormatException("balance: bad " + key);
        public string Text(string key) => Take(key) is string s && s != "" ? s : throw new FormatException("balance: bad " + key);
        public List<object> List(string key) => Take(key) as List<object> ?? throw new FormatException("balance: bad " + key);
        public void End() { foreach (var key in map.Keys) if (!used.Contains(key)) throw new FormatException("balance: unknown " + key); }
    }

    public sealed class ToolConfig
    {
        public readonly string Id;
        public readonly long UnitsPerSecond, HalfWidthMm, HalfLengthMm, DepthMm, PulseMs, SpinUpMs, CostCoins, TargetSecondsMin, TargetSecondsMax;
        /// <summary>Прямоугольная гребёнка; иначе эллипс.</summary>
        public readonly bool Comb;

        internal ToolConfig(object o)
        {
            var r = new ConfigReader(o);
            Id = r.Text("id");
            var zone = r.Text("zone");
            if (zone != "rect" && zone != "ellipse") throw new FormatException("balance: bad zone");
            Comb = zone == "rect";
            UnitsPerSecond = r.Number("unitsPerSecond", 1_000_000);
            HalfWidthMm = r.Number("halfWidthMm", 1000);
            HalfLengthMm = r.Number("halfLengthMm", 1000);
            DepthMm = r.Number("depthMm", 1000);
            PulseMs = r.Number("pulseMs", 1000);
            SpinUpMs = r.Number("spinUpMs", 1000);
            CostCoins = r.Number("costCoins", min: 0);
            TargetSecondsMin = r.Number("targetSecondsMin", 600);
            TargetSecondsMax = r.Number("targetSecondsMax", 600, TargetSecondsMin);
            r.End();
        }
    }

    public readonly struct UpgradeLevel
    {
        public readonly long CostCoins, BonusPercent;
        public UpgradeLevel(long cost, long bonus) { CostCoins = cost; BonusPercent = bonus; }
    }

    /// <summary>Числа баланса из balance.json. Все они кандидаты до M4, единицы указаны в именах.</summary>
    public sealed class BalanceConfig
    {
        public readonly string Version;
        public readonly long SheepCount, SheepYieldGrams, RegrowMs, CompletionPermille, BagCapacityGrams, PriceCoinsPerKg, CreditFactor;
        /// <summary>По порядку ступеней и клавиш 1–6. Первый бесплатный.</summary>
        public readonly IReadOnlyList<ToolConfig> Tools;
        public readonly IReadOnlyList<UpgradeLevel> SpeedLevels, WidthLevels;

        BalanceConfig(object o, bool testing)
        {
            var r = new ConfigReader(o);
            Version = r.Text("balanceVersion");
            r.Text("status");
            SheepCount = r.Number("sheepCount", 250);
            SheepYieldGrams = r.Number("sheepYieldGrams", 1_000_000);
            RegrowMs = r.Number("regrowMs", 3_600_000);
            CompletionPermille = r.Number("completionPermille", 1000);
            BagCapacityGrams = r.Number("bagCapacityGrams");
            PriceCoinsPerKg = r.Number("priceCoinsPerKg");
            CreditFactor = r.Number("creditFactor");
            Tools = r.List("tools").Select(x => new ToolConfig(x)).ToArray();
            if (!Tools.Select(x => x.Id).SequenceEqual(ToolIds.All)) throw new FormatException("balance: bad tool list");
            if (Tools[0].CostCoins != 0 || Tools.Skip(1).Any(x => x.CostCoins == 0)) throw new FormatException("balance: only the first tool is free");
            SpeedLevels = Levels(r.List("speedLevels"));
            WidthLevels = Levels(r.List("widthLevels"));
            r.End();
            if (!testing) return;
            Version += "-test";
            RegrowMs = 5000;
            BagCapacityGrams = 1_000_000;
        }

        static UpgradeLevel[] Levels(List<object> list)
        {
            var levels = list.Select(x => { var r = new ConfigReader(x); var l = new UpgradeLevel(r.Number("costCoins"), r.Number("bonusPercent", 1000)); r.End(); return l; }).ToArray();
            for (var i = 1; i < levels.Length; i++) if (levels[i].BonusPercent <= levels[i - 1].BonusPercent) throw new FormatException("balance: bonus must grow");
            return levels;
        }

        /// <param name="testing">Проверка инструментов: быстрое отрастание и большой мешок, остальное то же.</param>
        public static BalanceConfig Parse(string json, bool testing = false) => new BalanceConfig(MiniJson.Parse(json), testing);
    }
}
