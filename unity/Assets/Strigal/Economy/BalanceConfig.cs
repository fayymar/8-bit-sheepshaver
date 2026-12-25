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
        public bool Flag(string key) => Take(key) is bool b ? b : throw new FormatException("balance: bad " + key);
        public bool Has(string key) => map.ContainsKey(key);
        public object Any(string key) => Take(key);
        public void End() { foreach (var key in map.Keys) if (!used.Contains(key)) throw new FormatException("balance: unknown " + key); }
    }

    public sealed class ToolConfig
    {
        public readonly string Id;
        public readonly long UnitsPerSecond, HalfWidthMm, HalfLengthMm, DepthMm, PulseMs, SpinUpMs, CostCoins, Plan, TargetSecondsMin, TargetSecondsMax;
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
            Plan = r.Number("plan", 100);
            TargetSecondsMin = r.Number("targetSecondsMin", 600);
            TargetSecondsMax = r.Number("targetSecondsMax", 600, TargetSecondsMin);
            r.End();
        }
    }

    public readonly struct UpgradeLevel
    {
        public readonly long CostCoins, BonusPercent, Plan;
        public UpgradeLevel(long cost, long bonus, long plan) { CostCoins = cost; BonusPercent = bonus; Plan = plan; }
    }

    /// <summary>Числа баланса из balance.json. Все они кандидаты, единицы указаны в именах.</summary>
    public sealed class BalanceConfig
    {
        public readonly string Version;
        public readonly long SheepCount, SheepYieldGrams, RegrowMs, CompletionPermille, BagCapacityGrams, PriceCoinsPerKg, GoldYieldFactor, GoldWaitingMax;
        /// <summary>Работники: стрижка целой овцы и скорость ходьбы без улучшений.</summary>
        public readonly long ApprenticeShearMs, CrewWalkMmPerSecond;
        /// <summary>Автостанция: стрижка целой овцы без улучшений. Лента подачи: скорость овцы в пути.</summary>
        public readonly long AutoShearMs, FeedBeltMmPerSecond;
        /// <summary>Покупка этого инструмента открывает золото.</summary>
        public readonly string GoldUnlockTool;
        public readonly PlanTable Plans;
        public readonly Catalog Catalog;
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
            GoldYieldFactor = r.Number("goldYieldFactor", 100);
            GoldWaitingMax = r.Number("goldWaitingMax", 250);
            GoldUnlockTool = r.Text("goldUnlockTool");
            if (!ToolIds.All.Contains(GoldUnlockTool)) throw new FormatException("balance: bad goldUnlockTool");
            ApprenticeShearMs = r.Number("apprenticeShearMs", 600_000);
            CrewWalkMmPerSecond = r.Number("crewWalkMmPerSecond", 20_000);
            AutoShearMs = r.Number("autoShearMs", 600_000);
            FeedBeltMmPerSecond = r.Number("feedBeltMmPerSecond", 30_000);
            Plans = new PlanTable(r.List("plans").Select(x =>
            {
                var p = new ConfigReader(x);
                var plan = new ProductionPlan(p.Text("id"), p.Number("thresholdGrams"), p.Number("creditFactor", 1_000_000), p.Number("bonusCoins", 1_000_000_000, 0));
                p.End();
                return plan;
            }));
            Tools = r.List("tools").Select(x => new ToolConfig(x)).ToArray();
            if (!Tools.Select(x => x.Id).SequenceEqual(ToolIds.All)) throw new FormatException("balance: bad tool list");
            if (Tools[0].CostCoins != 0 || Tools.Skip(1).Any(x => x.CostCoins == 0)) throw new FormatException("balance: only the first tool is free");
            SpeedLevels = Levels(r.List("speedLevels"));
            WidthLevels = Levels(r.List("widthLevels"));
            Catalog = new Catalog(Tools.Skip(1).Select((t, i) => new CatalogNode(t.Id, "tools", "owned", 0, true, new[] { new CatalogLevel(t.CostCoins, 1, t.Plan) },
                    i == 0 ? new Requirement[0] : new[] { new Requirement(Tools[i].Id, 1) }))
                .Append(Bonus(UpgradeIds.ShearSpeed, SpeedLevels)).Append(Bonus(UpgradeIds.ShearWidth, WidthLevels))
                .Concat(r.List("upgrades").Select(CatalogNode.Read)), Plans.Plans.Count);
            if (!Catalog.Nodes.Select(n => n.Id).OrderBy(x => x, StringComparer.Ordinal).SequenceEqual(ToolIds.All.Skip(1).Concat(UpgradeIds.All).OrderBy(x => x, StringComparer.Ordinal)))
                throw new FormatException("balance: bad upgrade list");
            r.End();
            if (!testing) return;
            Version += "-test";
            RegrowMs = 5000;
            GoldWaitingMax = 0; // замеры инструментов только на обычных овцах
            BagCapacityGrams = 1_000_000;
        }

        static UpgradeLevel[] Levels(List<object> list)
        {
            var levels = list.Select(x => { var r = new ConfigReader(x); var l = new UpgradeLevel(r.Number("costCoins"), r.Number("bonusPercent", 1000), r.Number("plan", 100)); r.End(); return l; }).ToArray();
            for (var i = 1; i < levels.Length; i++) if (levels[i].BonusPercent <= levels[i - 1].BonusPercent) throw new FormatException("balance: bonus must grow");
            return levels;
        }

        static CatalogNode Bonus(string id, IReadOnlyList<UpgradeLevel> levels) => new CatalogNode(id, "shearing", "percent", 0, true,
            levels.Select(l => new CatalogLevel(l.CostCoins, l.BonusPercent, l.Plan)).ToArray(), new Requirement[0]);

        /// <param name="testing">Проверка инструментов: быстрое отрастание и большой мешок, остальное то же.</param>
        public static BalanceConfig Parse(string json, bool testing = false) => new BalanceConfig(MiniJson.Parse(json), testing);
    }
}
