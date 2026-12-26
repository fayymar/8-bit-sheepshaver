using System;

namespace Strigal.Economy
{
    /// <summary>
    /// Измеренный поток сдач за последние пять минут работы фермы: руками и работниками отдельно.
    /// Пока измерено меньше минуты, цифр нет. В сейв не входит: после загрузки измерение начинается заново.
    /// </summary>
    public sealed class FlowStats
    {
        const int Buckets = 30, BucketMs = 10_000;
        public const long EnoughMs = 60_000;
        readonly long[] manual = new long[Buckets], auto = new long[Buckets], coins = new long[Buckets], credited = new long[Buckets];
        int at;
        long inBucket, observed;

        internal void Add(Delivery d, bool byHand)
        {
            (byHand ? manual : auto)[at] += d.Grams;
            coins[at] += d.Coins;
            credited[at] += d.CreditedGrams;
        }

        internal void Advance(long ms)
        {
            observed += ms;
            for (inBucket += ms; inBucket >= BucketMs; inBucket -= BucketMs)
            {
                at = (at + 1) % Buckets;
                manual[at] = auto[at] = coins[at] = credited[at] = 0;
            }
        }

        /// <summary>За какое время посчитаны цифры.</summary>
        public long WindowMs => Math.Min(observed, (Buckets - 1) * BucketMs + inBucket);
        public bool Measured => WindowMs >= EnoughMs;
        long PerMinute(long[] a) { long s = 0; foreach (var x in a) s = checked(s + x); return Measured ? checked(s * 60) / (WindowMs / 1000) : 0; }
        public long ManualGramsPerMinute => PerMinute(manual);
        public long AutoGramsPerMinute => PerMinute(auto);
        public long CoinsPerMinute => PerMinute(coins);
        public long CreditedPerMinute => PerMinute(credited);
    }

    public sealed partial class Farm
    {
        public FlowStats Flow { get; } = new FlowStats();

        /// <summary>
        /// Через сколько минут закроется текущий план, если поток не изменится, с округлением вверх.
        /// null, если сдач нет, ещё не измерено или планы кончились: обещать нечего.
        /// </summary>
        public long? MinutesToPlan
        {
            get
            {
                var rate = Flow.CreditedPerMinute;
                if (AllPlansDone || rate <= 0) return null;
                var left = Plan.ThresholdGrams - State.CreditedGrams;
                return left <= 0 ? 0 : (left - 1) / rate + 1;
            }
        }
    }
}
