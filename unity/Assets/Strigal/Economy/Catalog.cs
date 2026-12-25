using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;

namespace Strigal.Economy
{
    public readonly struct Requirement
    {
        public readonly string Id;
        public readonly long Level;
        public Requirement(string id, long level) { Id = id; Level = level; }
    }

    /// <summary>Уровень улучшения: цена, значение после покупки и план, с которого он продаётся.</summary>
    public readonly struct CatalogLevel
    {
        public readonly long CostCoins, Value, Plan;
        public CatalogLevel(long cost, long value, long plan) { CostCoins = cost; Value = value; Plan = plan; }
    }

    /// <summary>Улучшение магазина: конечный ряд уровней. Смысл Value задаёт Unit.</summary>
    public sealed class CatalogNode
    {
        public static readonly IReadOnlyList<string> Categories = new[] { "tools", "shearing", "character", "herd", "equipment", "automation", "pet" };
        public static readonly IReadOnlyList<string> Units = new[] { "owned", "percent", "grams", "count", "ms", "permille", "perMinute" };
        public readonly string Id, Category, Unit;
        public readonly long BaseValue;
        /// <summary>Система уже работает в игре. Остальные видны, но не продаются.</summary>
        public readonly bool Available;
        public readonly IReadOnlyList<CatalogLevel> Levels;
        public readonly IReadOnlyList<Requirement> Requires;

        public CatalogNode(string id, string category, string unit, long baseValue, bool available, IReadOnlyList<CatalogLevel> levels, IReadOnlyList<Requirement> requires)
        { Id = id; Category = category; Unit = unit; BaseValue = baseValue; Available = available; Levels = levels; Requires = requires; }

        public long ValueAt(long level) => level <= 0 ? BaseValue : Levels[(int)Math.Min(level, Levels.Count) - 1].Value;

        internal static CatalogNode Read(object o)
        {
            var r = new ConfigReader(o);
            string id = r.Text("id"), category = r.Text("category"), unit = r.Text("unit");
            var baseValue = r.Number("baseValue", min: 0);
            var available = r.Flag("available");
            var requires = r.List("requires").Select(x =>
            {
                var q = new ConfigReader(x);
                var requirement = new Requirement(q.Text("id"), q.Number("level", 1000));
                q.End();
                return requirement;
            }).ToArray();
            var levels = new List<CatalogLevel>();
            if (r.Has("series"))
            {
                // длинный ряд одинаковых покупок: цена растёт на growthPermille, дробная часть копится, а не теряется
                var q = new ConfigReader(r.Any("series"));
                long count = q.Number("count", 1000), milli = checked(q.Number("costCoins", 1_000_000_000) * 1000), growth = q.Number("growthPermille", 10_000, 1000);
                long step = q.Number("step", 1_000_000), plan = q.Number("plan", 100);
                q.End();
                for (var i = 1; i <= count; i++)
                {
                    levels.Add(new CatalogLevel(milli / 1000, baseValue + step * i, plan));
                    milli = checked(milli * growth) / 1000;
                }
            }
            else
                foreach (var x in r.List("levels"))
                {
                    var q = new ConfigReader(x);
                    levels.Add(new CatalogLevel(q.Number("costCoins"), q.Number("value", min: 0), q.Number("plan", 100)));
                    q.End();
                }
            r.End();
            return new CatalogNode(id, category, unit, baseValue, available, levels, requires);
        }
    }

    /// <summary>Все улучшения игры как граф зависимостей. Конструктор отвергает циклы, неизвестные ссылки и недостижимые покупки.</summary>
    public sealed class Catalog
    {
        public readonly IReadOnlyList<CatalogNode> Nodes;
        readonly Dictionary<string, CatalogNode> byId = new Dictionary<string, CatalogNode>(StringComparer.Ordinal);
        public CatalogNode this[string id] => byId.TryGetValue(id, out var n) ? n : throw new ArgumentException("unknown upgrade " + id);

        public Catalog(IEnumerable<CatalogNode> nodes, int plans)
        {
            Nodes = nodes.ToArray();
            foreach (var n in Nodes)
            {
                if (byId.ContainsKey(n.Id)) throw Bad(n, "duplicate id");
                byId.Add(n.Id, n);
                if (!CatalogNode.Categories.Contains(n.Category) || !CatalogNode.Units.Contains(n.Unit)) throw Bad(n, "unknown category or unit");
                if (n.Levels.Count == 0) throw Bad(n, "no levels");
                long plan = 1, value = n.BaseValue;
                var down = n.Levels[0].Value < n.BaseValue;
                foreach (var l in n.Levels)
                {
                    if (l.CostCoins < 1) throw Bad(n, "free level");
                    if (l.Value == value || l.Value < value != down) throw Bad(n, "every level must move the value the same way");
                    if (l.Plan < plan || l.Plan > plans) throw Bad(n, "unreachable plan");
                    plan = l.Plan;
                    value = l.Value;
                }
            }
            foreach (var n in Nodes)
                foreach (var q in n.Requires)
                    if (!byId.TryGetValue(q.Id, out var target)) throw Bad(n, "unknown requirement " + q.Id);
                    else if (q.Level < 1 || q.Level > target.Levels.Count) throw Bad(n, "requires a level that does not exist: " + q.Id);
            // всё, что не удаётся открыть, начав с пустого списка, стоит в цикле
            var open = new HashSet<string>(StringComparer.Ordinal);
            while (true)
            {
                var next = Nodes.Where(n => !open.Contains(n.Id) && n.Requires.All(q => open.Contains(q.Id))).ToArray();
                if (next.Length == 0) break;
                foreach (var n in next) open.Add(n.Id);
            }
            foreach (var n in Nodes) if (!open.Contains(n.Id)) throw Bad(n, "requirement cycle");
        }

        static FormatException Bad(CatalogNode n, string why) => new FormatException("catalog: " + n.Id + ": " + why);
    }
}
