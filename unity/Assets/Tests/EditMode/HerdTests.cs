using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>M6: покупка овец до 250, вместимость загона, пастбище и места в загоне.</summary>
    public class HerdTests
    {
        static BalanceConfig Balance() => BalanceConfig.Parse(File.ReadAllText("Assets/Strigal/Data/Resources/balance.json"));
        static Farm Rich() => new Farm(new SaveData { Coins = 1_000_000_000_000, PlansCompleted = 6, CreditedGrams = 100_000_000_000 }, Balance());

        [Test] public void Buying_AddsOneSheepAndStopsAtThePenSize()
        {
            var f = Rich();
            Assert.AreEqual((5, 10L), (f.State.Sheep.Count, f.PenCapacity));
            for (var n = 6; n <= 10; n++)
            {
                Assert.AreEqual(ShopBlock.None, f.TryBuy(UpgradeIds.Sheep));
                Assert.AreEqual(n, f.State.Sheep.Count);
                Assert.AreEqual(SheepState.ReadyNormal, f.State.Sheep[n - 1].State);
            }
            var before = SaveCodec.Encode(f.State);
            Assert.AreEqual(ShopBlock.PenFull, f.TryBuy(UpgradeIds.Sheep));
            Assert.AreEqual(before, SaveCodec.Encode(f.State));
        }

        [Test] public void Herd_GrowsTo250WithStableIdsAndNotFurther()
        {
            var f = Rich();
            var guard = 0;
            while (f.Shop.Check(UpgradeIds.Sheep) != ShopBlock.SoldOut && guard++ < 500)
            {
                var ids = f.State.Sheep.Select(s => s.Id).ToArray();
                if (f.TryBuy(UpgradeIds.Sheep) == ShopBlock.PenFull) Assert.AreEqual(ShopBlock.None, f.TryBuy(UpgradeIds.Pen));
                CollectionAssert.AreEqual(ids, f.State.Sheep.Take(ids.Length).Select(s => s.Id));
                Assert.LessOrEqual(f.State.Sheep.Count, f.PenCapacity);
            }
            Assert.AreEqual((250, 250L), (f.State.Sheep.Count, f.PenCapacity));
            Assert.AreEqual(250, f.State.Sheep.Select(s => s.Id).Distinct().Count());
            Assert.AreEqual(ShopBlock.SoldOut, f.TryBuy(UpgradeIds.Sheep));
            Assert.AreEqual(250, f.State.Sheep.Count);

            var json = SaveCodec.Encode(f.State);
            var again = new Farm(SaveCodec.Decode(json), Balance());
            Assert.AreEqual(json, SaveCodec.Encode(again.State), "reload adds nothing and loses nothing");
        }

        [Test] public void Pasture_ShortensGrowthAndKeepsTheGrownPart()
        {
            var f = Rich();
            var s = f.State.Sheep[0];
            Array.Clear(s.Wool, 0, s.Wool.Length);
            s.State = SheepState.Returning;
            f.Arrive(s);
            Assert.AreEqual(75_000, s.RegrowMsLeft);
            f.Tick(37_500);
            Assert.AreEqual(500, f.GrowthPermille(s));
            Assert.AreEqual(ShopBlock.None, f.TryBuy(UpgradeIds.Pasture));
            Assert.AreEqual((500L, 30_000L), (f.GrowthPermille(s), s.RegrowMsLeft));
            Assert.AreEqual(0, f.Tick(29_999));
            Assert.AreEqual(1, f.Tick(1));
            Assert.AreEqual(SheepState.ReadyNormal, s.State);
            while (f.TryBuy(UpgradeIds.Pasture) == ShopBlock.None) { }
            Assert.AreEqual(22_000, f.RegrowMs);
        }

        /// <summary>Сейв M4 без улучшений стада открывается с теми же пятью овцами.</summary>
        [Test] public void OldSave_KeepsFiveSheep()
        {
            var d = SaveCodec.Decode(File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v3.json"));
            var ids = d.Sheep.Select(s => s.Id).ToArray();
            CollectionAssert.AreEqual(ids, new Farm(d, Balance()).State.Sheep.Select(s => s.Id));
        }

        /// <summary>Большое стадо в любом состоянии сохраняется целиком и быстро: запись идёт во время игры.</summary>
        [Test] public void Save250_RoundTrip()
        {
            var d = new SaveData { PlansCompleted = 5 };
            d.Upgrades[UpgradeIds.Sheep] = 245;
            d.Upgrades[UpgradeIds.Pen] = 6;
            var f = new Farm(d, Balance());
            foreach (var s in d.Sheep.Where((_, i) => i % 2 == 0))
            {
                Array.Clear(s.Wool, 0, s.Wool.Length);
                s.State = SheepState.Growing;
                s.RegrowMsLeft = 1000;
            }
            var json = SaveCodec.Encode(d);
            var clock = System.Diagnostics.Stopwatch.StartNew();
            for (var i = 0; i < 20; i++) SaveCodec.Encode(d);
            TestContext.WriteLine("SAVE_250 bytes=" + json.Length + " encode_ms=" + clock.Elapsed.TotalMilliseconds / 20);
            Assert.AreEqual(json, SaveCodec.Encode(SaveCodec.Decode(json)));
            Assert.AreEqual(250, f.State.Sheep.Count);
        }

        [Test] public void Places_FitEveryPenLeaveTheAisleAndDoNotOverlap()
        {
            var pens = Balance().Catalog[UpgradeIds.Pen];
            CollectionAssert.AreEqual(PenLayout.Sizes.Select(s => (long)s.Capacity), new[] { pens.BaseValue }.Concat(pens.Levels.Select(l => l.Value)));
            var places = PenLayout.Places;
            Assert.AreEqual(250, places.Count);
            for (var i = 0; i < places.Count; i++)
            {
                var size = PenLayout.Sizes[PenLayout.IndexFor(i + 1)];
                var p = places[i];
                Assert.IsTrue(p.X < PenLayout.GateX - 0.6f && p.X > size.West + 0.6f && Math.Abs(p.Z - PenLayout.AisleZ) < size.Half - 0.6f, "place " + i + " " + p);
                Assert.Greater(Math.Abs(p.Z - PenLayout.AisleZ), PenLayout.AisleHalf + 0.4f, "place " + i + " is in the aisle");
                for (var j = 0; j < i; j++) Assert.Greater(Math.Pow(p.X - places[j].X, 2) + Math.Pow(p.Z - places[j].Z, 2), 1.2 * 1.2, i + " and " + j);
            }
        }
    }
}
