using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Numerics;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    public class FarmDomainTests
    {
        static readonly string Json = File.ReadAllText("Assets/Strigal/Data/Resources/balance.json");
        static readonly int[] All = Enumerable.Range(0, SheepRecord.WoolSegments).ToArray();
        static BalanceConfig Balance(params (string from, string to)[] edits)
        {
            var json = Json;
            foreach (var (from, to) in edits) { StringAssert.Contains(from, json); json = json.Replace(from, to); }
            return BalanceConfig.Parse(json);
        }
        static BalanceConfig BigBag() => Balance(("\"bagCapacityGrams\": 5000", "\"bagCapacityGrams\": 5000000"));
        static Farm WithSheepOnTable(BalanceConfig b, int index = 0)
        {
            var f = new Farm(new SaveData(), b);
            Assert.IsTrue(f.TryTake(f.State.Sheep[index]));
            Assert.IsFalse(f.TryPlace(), "sheep has not come yet");
            Assert.IsTrue(f.TryLead(f.State.Sheep[index]));
            Assert.IsTrue(f.TryPlace());
            return f;
        }

        [Test] public void NewFarm_HasFiveReadySheep()
        {
            var f = new Farm(new SaveData(), Balance());
            Assert.AreEqual(5, f.Count(SheepState.ReadyNormal));
            Assert.AreEqual(5, f.State.Sheep.Select(s => s.Id).Distinct().Count());
        }

        [Test] public void OnlyOneSheepIsLedAndOneStandsOnTable()
        {
            var f = WithSheepOnTable(Balance());
            Assert.IsTrue(f.TryTake(f.State.Sheep[1]));
            Assert.IsTrue(f.TryLead(f.State.Sheep[1]));
            Assert.IsFalse(f.TryTake(f.State.Sheep[2]), "second sheep led");
            Assert.IsFalse(f.TryPlace(), "table is occupied");
            Assert.IsFalse(f.TryTake(f.State.Sheep[0]), "sheep taken from the table");
            Assert.AreEqual((3, 1, 1), (f.Count(SheepState.ReadyNormal), f.Count(SheepState.InTransit), f.Count(SheepState.OnStation)));
        }

        [Test] public void ReleasedSheep_KeepsItsWool()
        {
            var f = new Farm(new SaveData(), Balance());
            var s = f.State.Sheep[0];
            f.TryTake(s);
            Assert.IsTrue(f.TryRelease(s));
            f.Arrive(s);
            Assert.AreEqual(SheepState.ReadyNormal, s.State);
            Assert.AreEqual(0, Farm.ShornPermille(s));
        }

        [Test] public void NoShearingOffTheTable()
        {
            var f = new Farm(new SaveData(), Balance());
            f.TryTake(f.State.Sheep[0]);
            Assert.AreEqual(0, f.Cut(All, 100000).Grams);
            Assert.AreEqual(0, f.State.BagGrams);
        }

        [TestCase(1)] [TestCase(7)] [TestCase(30)] [TestCase(997)] [TestCase(100000)]
        public void WholeFleece_GivesExactlyTheYield_ForAnyStep(int units)
        {
            var f = WithSheepOnTable(BigBag());
            long sum = 0;
            CutResult r;
            do { r = f.Cut(All, units); sum += r.Grams; Assert.AreEqual(sum, f.State.BagGrams); } while (!r.Finished);
            Assert.AreEqual(f.Balance.SheepYieldGrams, sum);
            Assert.AreEqual(0, f.Cut(All, units).Grams, "paid twice");
        }

        [Test] public void FinishesAt96PercentWithRemainderOnce()
        {
            var f = WithSheepOnTable(BigBag());
            var r = f.Cut(All, 67199);
            Assert.IsFalse(r.Finished);
            r = f.Cut(All, 1);
            Assert.IsTrue(r.Finished);
            Assert.AreEqual(2000, f.State.BagGrams);
            Assert.AreEqual(SheepState.Returning, f.State.Sheep[0].State);
            Assert.IsNull(f.OnTable);
        }

        [Test] public void FullBag_StopsTheCutAndKeepsProgress()
        {
            var f = WithSheepOnTable(Balance(("\"bagCapacityGrams\": 5000", "\"bagCapacityGrams\": 700")));
            long delivered = 0;
            var s = f.OnTable;
            for (var trip = 0; trip < 10 && f.OnTable != null; trip++)
            {
                CutResult r;
                var guard = 0;
                do r = f.Cut(All, 333); while (!r.Finished && !r.BagFull && guard++ < 1000);
                Assert.LessOrEqual(f.State.BagGrams, 700);
                if (r.Finished) break;
                var wool = s.Wool.ToArray();
                Assert.AreEqual(0, f.Cut(All, 333).Grams);
                CollectionAssert.AreEqual(wool, s.Wool, "wool was cut into a full bag");
                delivered += f.Deliver().Grams;
            }
            Assert.AreEqual(2000, delivered + f.State.BagGrams);
            Assert.AreEqual(3, (delivered + f.State.BagGrams + 699) / 700);
        }

        [Test] public void Regrowth_TakesConfiguredTimeOnceReturned()
        {
            var f = WithSheepOnTable(BigBag());
            var s = f.OnTable;
            while (!f.Cut(All, 5000).Finished) { }
            f.Tick(1_000_000);
            Assert.AreEqual(SheepState.Returning, s.State, "must not grow on the way");
            f.Arrive(s);
            f.Tick(74_999);
            Assert.AreEqual(SheepState.Growing, s.State);
            Assert.IsFalse(f.TryTake(s));
            f.Tick(1);
            Assert.AreEqual(SheepState.ReadyNormal, s.State);
            Assert.AreEqual((0L, 0L), (s.GramsTaken, Farm.ShornPermille(s)));
        }

        [Test] public void Delivery_PaysOnce()
        {
            var f = WithSheepOnTable(BigBag());
            while (!f.Cut(All, 5000).Finished) { }
            var d = f.Deliver();
            Assert.AreEqual((2000L, 20L), (d.Grams, d.Coins));
            Assert.AreEqual((2000L, 2000L, 20L, 0L), (f.State.FactGrams, f.State.CreditedGrams, f.State.Coins, f.State.BagGrams));
            Assert.AreEqual(0, f.Deliver().Coins);
            Assert.AreEqual(20, f.State.Coins);
        }

        [Test] public void Purchase_NeedsMoneyAndHappensOnce()
        {
            var cost = Balance().SpeedLevels[0].CostCoins;
            var f = new Farm(new SaveData { Coins = cost - 1 }, Balance());
            Assert.AreEqual(ShopBlock.Coins, f.Shop.TryBuy(UpgradeIds.ShearSpeed));
            var had = f.State.Coins = cost + Balance().SpeedLevels[1].CostCoins - 1;
            var before = f.ShearUnitsPerSecond;
            Assert.AreEqual(ShopBlock.None, f.Shop.TryBuy(UpgradeIds.ShearSpeed));
            Assert.AreEqual(ShopBlock.Coins, f.Shop.TryBuy(UpgradeIds.ShearSpeed), "the next level costs more than is left");
            Assert.AreEqual(had - cost, f.State.Coins);
            Assert.AreEqual(before * 125 / 100, f.ShearUnitsPerSecond);
        }

        /// <summary>Случайные действия с перезагрузками: масса сходится, овцы не теряются.</summary>
        [Test] public void RandomPlay_ConservesWoolAcrossReloads([Range(1, 20)] int seed)
        {
            var rnd = new Random(seed);
            var b = Balance();
            var f = new Farm(new SaveData(), b);
            long cut = 0, spent = 0;
            for (var step = 0; step < 3000; step++)
            {
                var s = f.State.Sheep[rnd.Next(5)];
                switch (rnd.Next(10))
                {
                    case 0: if (rnd.Next(2) == 0) f.TryTake(s); else f.TryLead(s); break;
                    case 1: f.TryPlace(); break;
                    case 2: f.Arrive(s); break;
                    case 3: f.Tick(rnd.Next(20000)); break;
                    case 4: f.Deliver(); break;
                    case 5: if (rnd.Next(20) == 0) f.TryRelease(s); break;
                    case 6: var node = b.Catalog.Nodes[rnd.Next(b.Catalog.Nodes.Count)]; var level = f.Shop.Level(node.Id); if (f.TryBuy(node.Id) == ShopBlock.None) spent += node.Levels[(int)level].CostCoins; f.TrySelect(b.Tools[rnd.Next(6)]); break;
                    case 7: if (rnd.Next(5) == 0) f = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), b); break;
                    default: cut += f.Cut(All.Where(_ => rnd.Next(3) == 0).ToArray(), rnd.Next(9000)).Grams; break;
                }
                Assert.AreEqual(cut, f.State.BagGrams + f.State.FactGrams, "mass at step " + step);
                Assert.LessOrEqual(f.State.BagGrams, f.BagCapacityGrams);
                Assert.AreEqual(f.State.FactGrams * b.PriceCoinsPerKg, (f.State.Coins + spent) * 1000 + f.State.CoinRemainderMilli, "money at step " + step);
                Assert.AreEqual(f.Shop.Value(UpgradeIds.Sheep), f.State.Sheep.Count);
                Assert.LessOrEqual(f.State.Sheep.Count, f.PenCapacity);
                Assert.LessOrEqual(f.Count(SheepState.OnStation), 1);
                Assert.LessOrEqual(f.Count(SheepState.Reserved) + f.Count(SheepState.InTransit), 1);
                foreach (var x in f.State.Sheep) Assert.AreEqual(x.State == SheepState.Reserved || x.State == SheepState.InTransit || x.State == SheepState.OnStation, x.Owner != "", "owner");
            }
            Assert.Greater(f.State.FactGrams, 10_000, "nothing happened");
        }

        /// <summary>Каждая операция в каждом состоянии: либо разрешённый переход, либо полный отказ без изменений.</summary>
        [Test] public void Transitions_OnlyTheAllowedOnes([Values] SheepState from, [Values("take", "lead", "release", "place", "arrive", "cut", "tick")] string op)
        {
            var f = InState(from);
            var s = f.State.Sheep[0];
            var before = SaveCodec.Encode(f.State);
            switch (op)
            {
                case "take": f.TryTake(s); break;
                case "lead": f.TryLead(s); break;
                case "release": f.TryRelease(s); break;
                case "place": f.TryPlace(); break;
                case "arrive": f.Arrive(s); break;
                case "cut": while (f.Cut(All, 70000).Grams > 0) { } break;
                case "tick": f.Tick(75000); break;
            }
            var want = (from, op) switch
            {
                (SheepState.ReadyNormal, "take") => SheepState.Reserved,
                (SheepState.Reserved, "lead") => SheepState.InTransit,
                (SheepState.Reserved, "release") => SheepState.Returning,
                (SheepState.InTransit, "release") => SheepState.Returning,
                (SheepState.InTransit, "place") => SheepState.OnStation,
                (SheepState.OnStation, "cut") => SheepState.Returning,
                (SheepState.Returning, "arrive") => SheepState.Growing,
                (SheepState.Growing, "tick") => SheepState.ReadyNormal,
                _ => from,
            };
            Assert.AreEqual(want, s.State);
            if (want == from) Assert.AreEqual(before, SaveCodec.Encode(f.State), "a refused operation changed the farm");
        }

        static Farm InState(SheepState state)
        {
            var f = new Farm(new SaveData(), BigBag());
            var s = f.State.Sheep[0];
            if (state == SheepState.ReadyNormal) return f;
            f.TryTake(s);
            if (state == SheepState.Reserved) return f;
            f.TryLead(s);
            if (state == SheepState.InTransit) return f;
            f.TryPlace();
            if (state == SheepState.OnStation) return f;
            while (!f.Cut(All, 5000).Finished) { }
            if (state == SheepState.Returning) return f;
            f.Arrive(s);
            return f;
        }

        [Test] public void Reload_InEveryState([Values] SheepState state)
        {
            var f = InState(state);
            if (state == SheepState.OnStation) f.Cut(All, 30000);
            f.Tick(1000);
            var s = f.State.Sheep[0];
            var g = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), f.Balance);
            var t = g.State.Sheep[0];
            var want = state == SheepState.Reserved || state == SheepState.InTransit ? SheepState.ReadyNormal : state == SheepState.Returning ? SheepState.Growing : state;
            Assert.AreEqual(want, t.State);
            Assert.AreEqual(want == SheepState.OnStation ? StationIds.Table : "", t.Owner);
            CollectionAssert.AreEqual(s.Wool, t.Wool);
            Assert.AreEqual((s.GramsTaken, f.State.BagGrams), (t.GramsTaken, g.State.BagGrams));
            if (state == SheepState.Growing) Assert.AreEqual(74000, t.RegrowMsLeft);
        }

        /// <summary>96% срезано, но остаток не помещается: овца не завершается и ничего не теряется.</summary>
        [Test] public void Completion_WaitsForRoomInTheBag()
        {
            var f = WithSheepOnTable(Balance(("\"bagCapacityGrams\": 5000", "\"bagCapacityGrams\": 1950")));
            var r = f.Cut(All, 67200);
            Assert.IsFalse(r.Finished);
            r = f.Cut(All, 70000);
            Assert.IsTrue(r.BagFull);
            Assert.AreEqual(1950, f.State.BagGrams);
            Assert.AreEqual(SheepState.OnStation, f.State.Sheep[0].State);
            f = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), f.Balance);
            Assert.AreEqual(1950, f.Deliver().Grams);
            r = f.Cut(new int[0], 1);
            Assert.IsTrue(r.Finished);
            Assert.AreEqual(50, r.Grams);
            Assert.AreEqual(2000, f.State.BagGrams + f.State.FactGrams);
        }

        [Test] public void FractionalCoins_DoNotDependOnSplitting([Values(1, 7, 333, 2000)] int part)
        {
            var f = new Farm(new SaveData(), Balance());
            for (long left = 12345; left > 0; left -= part) { f.State.BagGrams = Math.Min(left, part); f.Deliver(); }
            Assert.AreEqual((123L, 450L, 12345L, 12345L), (f.State.Coins, f.State.CoinRemainderMilli, f.State.FactGrams, f.State.CreditedGrams));
        }

        [Test] public void Delivery_OverflowKeepsTheBag()
        {
            var f = new Farm(new SaveData { Coins = long.MaxValue, BagGrams = 1000 }, Balance());
            var before = SaveCodec.Encode(f.State);
            Assert.Throws<OverflowException>(() => f.Deliver());
            Assert.AreEqual(before, SaveCodec.Encode(f.State));
        }

        /// <summary>Один и тот же проход по овце за одно и то же время при разной частоте кадров.</summary>
        [Test] public void Cut_DoesNotDependOnFrameRate()
        {
            long Run(double fps, double seconds)
            {
                var f = WithSheepOnTable(BigBag());
                var stroke = new ShearStroke();
                var eye = new Vector3(1.05f, 0.4f, 0);
                var frames = (int)Math.Round(fps * seconds);
                for (var i = 1; i <= frames; i++)
                {
                    var t = i / fps;
                    var aim = new Vector3(0.3f, 0.15f, (float)(0.4 * Math.Sin(t * 1.5)));
                    stroke.Advance(f, eye, Vector3.Normalize(aim - eye), Vector3.UnitZ, 1 / fps);
                }
                return f.State.BagGrams;
            }
            var want = Run(240, 8);
            Assert.Greater(want, 200);
            foreach (var fps in new[] { 15.0, 30, 60, 144, 1000 }) Assert.AreEqual(want, Run(fps, 8), want * 0.02, fps + " fps");
        }

        [Test] public void Balance_RejectsBadConfig()
        {
            Assert.Throws<FormatException>(() => Balance(("\"regrowMs\": 75000", "\"regrowMs\": 0")));
            Assert.Throws<FormatException>(() => Balance(("\"regrowMs\"", "\"regrowSeconds\"")));
        }

        [Test] public void Units_NeverRoundUpToTheGoal()
        {
            Assert.AreEqual("99,99", Units.Kg(99_999, "ru"));
            Assert.AreEqual("0.05", Units.Kg(50, "en"));
            Assert.AreEqual(99, Units.Percent(99_999, 100_000));
            Assert.AreEqual(100, Units.Percent(100_000, 100_000));
        }
    }

    public class FleeceTests
    {
        static readonly ShearZone Shears = new ShearZone(false, 0.15f, 0.15f, 0.11f);
        static readonly int[] Full = Enumerable.Repeat(1000, SheepRecord.WoolSegments).ToArray();

        static HashSet<int> Reachable(Vector3 eye)
        {
            var seen = new HashSet<int>();
            var touched = new List<int>();
            for (var x = -0.6f; x <= 0.6f; x += 0.04f)
                for (var y = -0.5f; y <= 0.6f; y += 0.04f)
                    for (var z = -0.7f; z <= 0.7f; z += 0.04f)
                    {
                        Fleece.Touch(eye, Vector3.Normalize(new Vector3(x, y, z) - eye), Vector3.UnitZ, Shears, Full, touched, out _, out _);
                        seen.UnionWith(touched);
                    }
            return seen;
        }

        [Test] public void FarSideIsNotCutThroughTheSheep()
        {
            var seen = Reachable(new Vector3(1f, 0.43f, 0));
            Assert.IsNotEmpty(seen);
            foreach (var i in seen) Assert.Greater(Vector3.Dot(Fleece.Normal(i), new Vector3(1f, 0.43f, 0) - Fleece.Position(i)), 0);
            // нижняя половина дальнего бока
            for (var i = 0; i < Full.Length; i++) if (Fleece.Position(i).X < -0.25f) Assert.IsFalse(seen.Contains(i), "segment " + i);
        }

        [Test] public void HeadIsAnObstacle()
        {
            var eye = new Vector3(0, 0.4f, 1.3f);
            Assert.IsFalse(Fleece.Hit(eye, Vector3.Normalize(new Vector3(0, 0.15f, 0.4f) - eye), out _), "cut through the head");
            Assert.IsTrue(Fleece.Hit(eye, Vector3.Normalize(new Vector3(0.25f, 0.1f, 0.2f) - eye), out _), "side of the body is open");
        }

        [Test] public void EverySegmentIsReachableWithRotation()
        {
            var seen = new HashSet<int>();
            for (var a = 0; a < 360; a += 45) seen.UnionWith(Reachable(new Vector3((float)Math.Cos(a * Math.PI / 180), 0.43f, (float)Math.Sin(a * Math.PI / 180))));
            Assert.AreEqual(Full.Length, seen.Count);
        }

        [Test] public void MissDoesNothing()
        {
            var touched = new List<int>();
            Fleece.Touch(new Vector3(1, 0.4f, 0), Vector3.UnitY, Vector3.UnitZ, Shears, Full, touched, out var contact, out _);
            Assert.IsFalse(contact);
            Assert.IsEmpty(touched);
        }
    }
}
