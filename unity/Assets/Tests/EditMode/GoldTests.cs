using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>M7: золотая шерсть, отдельный стол и собака.</summary>
    public class GoldTests
    {
        static readonly int[] All = Enumerable.Range(0, SheepRecord.WoolSegments).ToArray();
        static BalanceConfig Balance() => BalanceConfig.Parse(File.ReadAllText("Assets/Strigal/Data/Resources/balance.json"));

        static Farm Open(long seed = 1, int nose = 0, bool delivery = false)
        {
            var d = new SaveData { GoldRandom = seed, PlansCompleted = 5, CreditedGrams = 20_000_000_000 };
            foreach (var t in ToolIds.All.Take(3)) d.Tools.Add(t);
            d.Upgrades[UpgradeIds.Bag] = 5;
            if (nose > 0) d.Upgrades[UpgradeIds.DogNose] = nose;
            if (delivery) { d.Upgrades[UpgradeIds.Dog] = 1; d.Upgrades[UpgradeIds.DogDelivery] = 1; }
            return new Farm(d, Balance());
        }

        static void Shorn(SheepRecord s) { Array.Clear(s.Wool, 0, s.Wool.Length); s.Golden = false; s.State = SheepState.Growing; s.RegrowMsLeft = 1; }

        /// <summary>Вырастить одну овцу n раз; золотую сразу считать остриженной, чтобы предел не мешал.</summary>
        static int CountGold(Farm f, int n)
        {
            var gold = 0;
            var s = f.State.Sheep[0];
            for (var i = 0; i < n; i++) { Shorn(s); f.Tick(1); if (s.Golden) gold++; }
            return gold;
        }

        [Test] public void Gold_IsClosedBeforeTheThirdTool()
        {
            var f = new Farm(new SaveData(), Balance());
            Assert.IsFalse(f.GoldOpen);
            Assert.AreEqual(0, CountGold(f, 5000));
            Assert.AreEqual((0L, 1L), (f.State.GoldenSeen, f.State.GoldRandom));
        }

        [Test] public void FirstGold_IsGuaranteedOnce()
        {
            for (var seed = 1; seed <= 50; seed++)
            {
                var f = Open(seed);
                Assert.AreEqual(1, CountGold(f, 1), "seed " + seed);
                Assert.AreEqual(1, f.State.GoldenSeen);
            }
            Assert.Less(Enumerable.Range(1, 50).Sum(seed => { var f = Open(seed); CountGold(f, 1); return CountGold(f, 1); }), 8, "the second one is by chance");
        }

        /// <summary>Доля золота за 100 000 отрастаний: 2, 3, 4 и 5% по ступеням нюха, отклонение не больше 4 сигм.</summary>
        [Test] public void Chance_MatchesTheConfig([Range(0, 3)] int nose, [Values(1, 777, 123456789)] int seed)
        {
            var f = Open(seed, nose);
            var p = new[] { 0.02, 0.03, 0.04, 0.05 }[nose];
            Assert.AreEqual((long)Math.Round(p * 1000), f.GoldChancePermille);
            const int n = 100_000;
            Assert.AreEqual(n * p, CountGold(f, n), 4 * Math.Sqrt(n * p * (1 - p)));
        }

        /// <summary>Сейв и загрузка между попытками ничего не меняют: золото нельзя «перебросить».</summary>
        [Test] public void Reload_DoesNotReroll()
        {
            Farm a = Open(5), b = Open(5);
            for (var i = 0; i < 2000; i++)
            {
                Shorn(a.State.Sheep[i % 5]); Shorn(b.State.Sheep[i % 5]);
                a.Tick(1);
                b = new Farm(SaveCodec.Decode(SaveCodec.Encode(b.State)), b.Balance);
                b.Tick(1);
                Assert.AreEqual(a.State.Sheep[i % 5].Golden, b.State.Sheep[i % 5].Golden, "step " + i);
            }
        }

        [Test] public void Waiting_NeverExceedsTheLimitAndNormalSheepContinue()
        {
            var f = Open(3, 3);
            f.State.Upgrades[UpgradeIds.Pen] = 3;
            f.State.Upgrades[UpgradeIds.Sheep] = 55;
            f = new Farm(f.State, f.Balance);
            for (var i = 0; i < 400; i++)
            {
                foreach (var s in f.State.Sheep.Where(s => !s.Golden)) Shorn(s);
                f.Tick(1);
                Assert.LessOrEqual(f.GoldenCount, f.Balance.GoldWaitingMax);
            }
            Assert.AreEqual(10, f.GoldenCount);
            Assert.AreEqual(50, f.State.Sheep.Count(s => !s.Golden && s.State == SheepState.ReadyNormal));
        }

        static SheepRecord Gold(Farm f, int i = 0) { var s = f.State.Sheep[i]; s.Golden = true; return s; }

        [Test] public void Gold_GivesTenTimesTheWoolOnceAndOnlyOnItsTable()
        {
            var f = Open();
            var s = Gold(f);
            Assert.IsTrue(f.TryTake(s) && f.TryLead(s));
            Assert.IsFalse(f.TryPlace(), "golden sheep on the regular table");
            Assert.IsTrue(f.TryPlace(StationIds.GoldTable));
            Assert.AreEqual(0, f.Cut(All, 1000).Grams, "nothing stands on the regular table");
            long cut = 0;
            for (var i = 0; i < 1000 && s.State == SheepState.OnStation; i++)
            {
                cut += f.Cut(All, 1000, StationIds.GoldTable).Grams;
                if (f.BagRoom == 0) f.Deliver();
            }
            Assert.AreEqual((20_000L, false, SheepState.Returning), (cut, s.Golden, s.State));
            f.Deliver();
            Assert.AreEqual(20_000, f.State.FactGrams);
            Assert.AreEqual(200, f.State.Coins, "price per kilogram is the same");
            f.Arrive(s);
            Assert.AreEqual(SheepState.Growing, s.State);
        }

        [Test] public void RegularSheep_IsNotPlacedOnTheGoldTable()
        {
            var f = Open();
            var s = f.State.Sheep[1];
            Assert.IsTrue(f.TryTake(s) && f.TryLead(s));
            Assert.IsFalse(f.TryPlace(StationIds.GoldTable));
            Assert.IsTrue(f.TryPlace());
        }

        [Test] public void GoldenState_SurvivesPartialShearAndReload()
        {
            var f = Open();
            var s = Gold(f);
            f.TryTake(s); f.TryLead(s); f.TryPlace(StationIds.GoldTable);
            f.Cut(All, 20_000, StationIds.GoldTable);
            var before = SaveCodec.Encode(f.State);
            f = new Farm(SaveCodec.Decode(before), f.Balance);
            Assert.AreEqual(before, SaveCodec.Encode(f.State));
            Assert.IsTrue(f.On(StationIds.GoldTable).Golden);
        }

        [Test] public void Dog_BringsOnlyGoldAndNeverBlocksTheRegularTable()
        {
            var f = Open(delivery: true);
            Assert.IsFalse(f.TryTake(f.State.Sheep[1], Farm.DogOwner), "regular sheep are not for the dog");
            SheepRecord a = Gold(f, 0), b = Gold(f, 2), normal = f.State.Sheep[1];
            Assert.IsTrue(f.TryTake(a, Farm.DogOwner));
            Assert.IsFalse(f.TryTake(b, Farm.DogOwner), "one at a time");
            Assert.IsTrue(f.TryTake(normal) && f.TryLead(normal) && f.TryPlace(), "the player works at the same time");
            Assert.IsTrue(f.TryLead(a) && f.TryPlace(StationIds.GoldTable, Farm.DogOwner));
            Assert.IsFalse(f.DogCanDeliver, "the gold table is busy");
            Assert.IsFalse(f.TryTake(b, Farm.DogOwner));
            Assert.AreEqual(SheepState.ReadyNormal, b.State);

            var noUpgrade = Open();
            Assert.IsFalse(noUpgrade.TryTake(Gold(noUpgrade), Farm.DogOwner));
        }

        /// <summary>Перезагрузка посреди дороги: овца возвращается в загон, оставаясь золотой.</summary>
        [Test] public void DogJob_IsReleasedOnReload()
        {
            var f = Open(delivery: true);
            var s = Gold(f);
            f.TryTake(s, Farm.DogOwner);
            f.TryLead(s);
            f = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), f.Balance);
            Assert.AreEqual((SheepState.ReadyNormal, true, ""), (f.State.Sheep[0].State, f.State.Sheep[0].Golden, f.State.Sheep[0].Owner));
            Assert.IsTrue(f.DogCanDeliver);
        }
    }
}
