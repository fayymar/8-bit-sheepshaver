using System;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>
    /// Учёт монет и массы (граммы) поверх SaveData. Вся арифметика checked, включая произведения.
    /// Цена и коэффициент приходят параметрами: баланс появится в M4.
    /// </summary>
    public sealed class Ledger
    {
        readonly SaveData state;
        public Ledger(SaveData state) { this.state = state; }

        /// <summary>Сдача партии. При переполнении бросает OverflowException и ничего не меняет.</summary>
        public void Deliver(long grams, long coinsPerKg, long creditFactor)
        {
            if (grams < 0 || coinsPerKg < 0 || creditFactor < 0) throw new ArgumentOutOfRangeException();
            checked
            {
                // граммы × монеты/кг = тысячные доли монеты
                var milli = grams * coinsPerKg + state.CoinRemainderMilli;
                var coins = state.Coins + milli / 1000;
                var fact = state.FactGrams + grams;
                var credited = state.CreditedGrams + grams * creditFactor;
                state.Coins = coins;
                state.CoinRemainderMilli = milli % 1000;
                state.FactGrams = fact;
                state.CreditedGrams = credited;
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
