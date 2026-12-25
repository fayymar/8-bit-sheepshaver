using System;
using System.Collections.Generic;
using System.Linq;

namespace Strigal.Economy
{
    /// <summary>Производственный план: суммарный порог зачтённой массы и норматив, по которому шерсть засчитывается, пока план не выполнен.</summary>
    public sealed class ProductionPlan
    {
        public readonly string Id;
        public readonly long ThresholdGrams, CreditFactor, BonusCoins;
        public ProductionPlan(string id, long thresholdGrams, long creditFactor, long bonusCoins)
        { Id = id; ThresholdGrams = thresholdGrams; CreditFactor = creditFactor; BonusCoins = bonusCoins; }
    }

    /// <summary>Планы по порядку. Правило порога — ADR-005: каждый грамм засчитывается по нормативу плана, действующего в момент его зачёта.</summary>
    public sealed class PlanTable
    {
        public readonly IReadOnlyList<ProductionPlan> Plans;

        public PlanTable(IEnumerable<ProductionPlan> plans)
        {
            Plans = plans.ToArray();
            if (Plans.Count == 0) throw new FormatException("balance: no plans");
            if (Plans.Select(p => p.Id).Distinct().Count() != Plans.Count) throw new FormatException("balance: duplicate plan");
            for (var i = 0; i < Plans.Count; i++)
                if (Plans[i].ThresholdGrams <= (i == 0 ? 0 : Plans[i - 1].ThresholdGrams) || Plans[i].CreditFactor < 1 || Plans[i].BonusCoins < 0)
                    throw new FormatException("balance: bad plan " + Plans[i].Id);
        }

        /// <summary>Один норматив без порогов.</summary>
        public static PlanTable Flat(long creditFactor) => new PlanTable(new[] { new ProductionPlan("flat", long.MaxValue, Math.Max(1, creditFactor), 0) });

        /// <summary>
        /// Зачесть массу. Меняет только переданные значения; при переполнении бросает OverflowException.
        /// Порог может быть превышен меньше чем на один грамм шерсти, то есть меньше чем на CreditFactor.
        /// </summary>
        /// <returns>Бонусы за планы, выполненные этой партией.</returns>
        public long Credit(long grams, ref long credited, ref long completed)
        {
            long bonus = 0;
            checked
            {
                while (true)
                {
                    while (completed < Plans.Count && credited >= Plans[(int)completed].ThresholdGrams) bonus += Plans[(int)completed++].BonusCoins;
                    if (grams == 0) return bonus;
                    var part = grams;
                    var k = Plans[(int)Math.Min(completed, Plans.Count - 1)].CreditFactor;
                    if (completed < Plans.Count)
                    {
                        var left = Plans[(int)completed].ThresholdGrams - credited;
                        part = Math.Min(grams, left / k + (left % k == 0 ? 0 : 1));
                    }
                    credited += part * k;
                    grams -= part;
                }
            }
        }
    }
}
