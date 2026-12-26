using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;
using Strigal.UI;
using UnityEngine;

namespace Strigal.Tests.EditMode
{
    /// <summary>M13: измеренный поток, прогноз и подсказки. Цифры берутся из настоящих сдач.</summary>
    public class FlowTests
    {
        static BalanceConfig Balance => BalanceConfig.Parse(Resources.Load<TextAsset>("balance").text);
        static Farm New(SaveData d = null) => new Farm(d ?? new SaveData(), Balance);
        static void ByHand(Farm f, long grams) { f.State.BagGrams = grams; f.Deliver(); }
        static void ByCrew(Farm f, long grams) { f.State.Cargo[CrewIds.Loader(0)] = grams; f.DeliverWool(CrewIds.Loader(0)); }

        [Test] public void Flow_SeparatesHandsFromCrew()
        {
            var f = New(new SaveData { PlansCompleted = 5 });
            ByHand(f, 3000); ByCrew(f, 9000);
            f.Tick(59_999);
            Assert.IsFalse(f.Flow.Measured);
            Assert.AreEqual((0L, 0L, 0L), (f.Flow.ManualGramsPerMinute, f.Flow.AutoGramsPerMinute, f.Flow.CoinsPerMinute));
            f.Tick(60_001);
            Assert.AreEqual((1500L, 4500L), (f.Flow.ManualGramsPerMinute, f.Flow.AutoGramsPerMinute));
            Assert.AreEqual(f.State.Coins / 2, f.Flow.CoinsPerMinute);
            Assert.AreEqual(f.State.FactGrams, 12_000);
        }

        [Test] public void Flow_ForgetsOldDeliveries()
        {
            var f = New();
            ByHand(f, 5000);
            f.Tick(290_000);
            Assert.Greater(f.Flow.ManualGramsPerMinute, 0);
            f.Tick(10_000);
            Assert.AreEqual(0, f.Flow.ManualGramsPerMinute);
            Assert.AreEqual(290_000, f.Flow.WindowMs);
        }

        [Test] public void Forecast_IsAbsentWithoutFlow()
        {
            var f = New();
            Assert.IsNull(f.MinutesToPlan);
            f.Tick(600_000);
            Assert.IsTrue(f.Flow.Measured);
            Assert.IsNull(f.MinutesToPlan, "zero flow promises nothing");
            var done = New(new SaveData { PlansCompleted = 6, CreditedGrams = 100_000_000_000 });
            ByHand(done, 5000);
            done.Tick(60_000);
            Assert.IsNull(done.MinutesToPlan);
        }

        [Test] public void Forecast_RoundsUpAndReachesThePlan()
        {
            var f = New();
            ByHand(f, 4000);
            f.Tick(120_000);
            var rate = f.Flow.CreditedPerMinute;
            var left = f.Plan.ThresholdGrams - f.State.CreditedGrams;
            var m = f.MinutesToPlan.Value;
            Assert.GreaterOrEqual(m * rate, left);
            Assert.Less((m - 1) * rate, left);
        }

        [Test] public void Flow_HugeNumbersDoNotOverflow()
        {
            var f = New(new SaveData { PlansCompleted = 5 });
            for (var i = 0; i < 29; i++) { ByHand(f, 1_000_000_000); f.Tick(10_000); }
            Assert.Greater(f.Flow.CreditedPerMinute, 0);
        }

        [Test] public void Hints_FollowTheFirstCycleAndEnd()
        {
            var f = New();
            Assert.AreEqual("hint.pen", Hints.Current(f));
            var s = f.State.Sheep[0];
            f.TryTake(s); Assert.AreEqual("hint.table", Hints.Current(f));
            f.TryLead(s); f.TryPlace(); Assert.AreEqual("hint.shear", Hints.Current(f));
            f.State.BagGrams = f.BagCapacityGrams; Assert.AreEqual("hint.deliver", Hints.Current(f));
            var rich = New(new SaveData { Coins = 1000 });
            Assert.AreEqual("hint.shop", Hints.Current(rich));
            Assert.AreEqual(ShopBlock.None, rich.TryBuy(UpgradeIds.ShearSpeed));
            Assert.IsNull(Hints.Current(rich));
        }
    }
}
