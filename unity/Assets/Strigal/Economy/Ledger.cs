using System;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>
    /// Учёт монет и массы (граммы) поверх SaveData. Вся арифметика checked, включая произведения.
    /// </summary>
    public sealed class Ledger
    {
        readonly SaveData state;
        public Ledger(SaveData state) { this.state = state; }

        /// <summary>Сдача партии. При переполнении бросает OverflowException и ничего не меняет.</summary>
        public void Deliver(long grams, long coinsPerKg, long creditFactor) => Deliver(grams, coinsPerKg, PlanTable.Flat(creditFactor));

        /// <summary>
        /// Сдача партии: монеты и фактическая масса один раз на всю партию, зачёт делится по порогам планов (ADR-005).
        /// При переполнении бросает OverflowException и ничего не меняет.
        /// </summary>
        public void Deliver(long grams, long coinsPerKg, PlanTable plans)
        {
            if (grams < 0 || coinsPerKg < 0) throw new ArgumentOutOfRangeException();
            checked
            {
                // граммы × монеты/кг = тысячные доли монеты
                var milli = grams * coinsPerKg + state.CoinRemainderMilli;
                long credited = state.CreditedGrams, completed = state.PlansCompleted;
                var coins = state.Coins + milli / 1000 + plans.Credit(grams, ref credited, ref completed);
                var fact = state.FactGrams + grams;
                state.Coins = coins;
                state.CoinRemainderMilli = milli % 1000;
                state.FactGrams = fact;
                state.CreditedGrams = credited;
                state.PlansCompleted = completed;
            }
        }

        public bool TrySpend(long coins)
        {
            if (coins < 0) throw new ArgumentOutOfRangeException(nameof(coins));
            if (coins > state.Coins) return false;
            state.Coins -= coins;
            return true;
        }
    }
}
