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
    public class ToolTests
    {
        static readonly string Json = File.ReadAllText("Assets/Strigal/Data/Resources/balance.json");
        static readonly int[] All = Enumerable.Range(0, SheepRecord.WoolSegments).ToArray();
        static BalanceConfig Balance(string bag = "5000000") => BalanceConfig.Parse(Json.Replace("\"bagCapacityGrams\": 5000", "\"bagCapacityGrams\": " + bag));

        static Farm OnTable(int tool, long speed = 0, long width = 0, string bag = "5000000")
        {
            var state = new SaveData { SpeedLevel = speed, WidthLevel = width };
            foreach (var id in ToolIds.All) state.Tools.Add(id);
            state.SelectedTool = ToolIds.All[tool];
            var f = new Farm(state, Balance(bag));
            f.TryTake(state.Sheep[0]); f.TryLead(state.Sheep[0]); f.TryPlace();
            return f;
        }

        static readonly Vector3 Eye = new Vector3(1.05f, 0.45f, 0);
        static Vector3 Aim(float y, float z) => Vector3.Normalize(new Vector3(0.3f, y, z) - Eye);

        [Test] public void NewGame_HasOnlyShears()
        {
            var f = new Farm(new SaveData(), Balance());
            CollectionAssert.AreEqual(new[] { true, false, false, false, false, false }, f.Balance.Tools.Select(f.Owns));
            Assert.AreEqual(ToolIds.Shears, f.Tool.Id);
            Assert.IsFalse(f.TrySelect(f.Balance.Tools[1]));
            Assert.AreEqual(ToolIds.Shears, f.Tool.Id);
        }

        /// <summary>Быстрое ведение с поворотом кисти: одна и та же траектория при разной частоте кадров.</summary>
        [Test] public void Cut_DoesNotDependOnFrameRate([Range(0, 5)] int tool)
        {
            const double seconds = 1.5;
            int[] Run(double fps, out long grams)
            {
                var f = OnTable(tool);
                var stroke = new ShearStroke();
                for (var i = 0; i <= fps * seconds; i++)
                {
                    var t = i / fps;
                    // полный проход вдоль овцы за полсекунды; ломаная, а не синус: между кадрами 15 к/с путь тот же
                    var z = (float)(0.45 * (Math.Abs((t * 2) % 2 - 1) * 2 - 1));
                    stroke.Advance(f, Eye, Aim(0.1f, z), Vector3.UnitZ, i == 0 ? 0 : 1 / fps);
                    if (f.OnTable == null) break;
                }
                grams = f.State.BagGrams;
                return f.State.Sheep[0].Wool;
            }
            Run(120, out var want);
            Assert.Greater(want, 50);
            foreach (var fps in new[] { 15.0, 30, 60, 144, 240, 1000 })
            {
                Run(fps, out var got);
                Assert.AreEqual(want, got, want * 0.03 + 5, fps + " fps");
            }
        }

        [Test] public void FastSweep_LeavesNoGaps([Values(15, 60, 240)] int fps)
        {
            var f = OnTable(5);
            var stroke = new ShearStroke();
            stroke.Advance(f, Eye, Aim(0.1f, 0), Vector3.UnitZ, 0.25); // раскрутка мотора
            var row = All.Where(i => Math.Abs(Fleece.Position(i).Y - 0.13f) < 0.03f && Fleece.Position(i).X > 0.2f && Math.Abs(Fleece.Position(i).Z) < 0.4f).ToArray();
            Assert.GreaterOrEqual(row.Length, 3);
            for (var i = 0; i <= fps / 5; i++) stroke.Advance(f, Eye, Aim(0.1f, -0.45f + 0.9f * i / (fps / 5f)), Vector3.UnitZ, 1.0 / fps);
            foreach (var i in row) Assert.Less(f.State.Sheep[0].Wool[i], 1000, "segment " + i + " was skipped");
        }

        [Test] public void MassIsExact_WithAnyToolAndMaxUpgrades([Range(0, 5)] int tool, [Values("5000000", "1950", "700")] string bag)
        {
            var f = OnTable(tool, 3, 3, bag);
            var stroke = new ShearStroke();
            long cut = 0;
            for (var i = 0; f.OnTable != null; i++)
            {
                Assert.Less(i, 20000, "never finished");
                var a = i * 0.05f; // обходим овцу кругом, взгляд гуляет вдоль неё
                var eye = new Vector3((float)Math.Cos(a) * 1.05f, 0.45f, (float)Math.Sin(a) * 1.05f);
                var look = new Vector3(0, 0.25f * (float)Math.Sin(i * 0.031), 0.4f * (float)Math.Sin(i * 0.017));
                var d = Vector3.Normalize(look - eye);
                var r = stroke.Advance(f, eye, d, Vector3.Normalize(Vector3.Cross(Vector3.UnitY, d)), 1 / 60.0);
                cut += r.Grams;
                Assert.AreEqual(cut, f.State.BagGrams + f.State.FactGrams);
                Assert.LessOrEqual(f.State.BagGrams, f.BagCapacityGrams);
                if (f.BagRoom == 0) f.Deliver();
            }
            Assert.AreEqual(2000, cut);
        }

        [Test] public void SwitchingMidSheep_KeepsWoolAndMass()
        {
            var f = OnTable(0);
            var rnd = new Random(3);
            var stroke = new ShearStroke();
            for (var i = 0; f.OnTable != null; i++)
            {
                Assert.Less(i, 20000);
                var wool = f.OnTable.Wool.ToArray();
                var bag = f.State.BagGrams;
                f.TrySelect(f.Balance.Tools[rnd.Next(6)]);
                stroke.Stop();
                CollectionAssert.AreEqual(wool, f.OnTable.Wool);
                Assert.AreEqual(bag, f.State.BagGrams);
                f.Cut(All, rnd.Next(4000));
            }
            Assert.AreEqual(2000, f.State.BagGrams);
        }

        [Test] public void WideZone_NeverCutsTheHiddenSide([Range(0, 5)] int tool)
        {
            var f = OnTable(tool, 3, 3);
            var stroke = new ShearStroke();
            for (var i = 0; i < 3000 && f.OnTable != null; i++) stroke.Advance(f, Eye, Aim(0.35f * (float)Math.Sin(i * 0.013), 0.5f * (float)Math.Sin(i * 0.007)), Vector3.UnitZ, 1 / 60.0);
            Assert.IsNotNull(f.OnTable, "sheep finished from one side");
            for (var i = 0; i < All.Length; i++)
                if (Vector3.Dot(Fleece.Normal(i), Eye - Fleece.Position(i)) <= 0) Assert.AreEqual(1000, f.OnTable.Wool[i], "hidden segment " + i);
        }

        [Test] public void Zones_GrowWithTierAndAreShapedDifferently()
        {
            var touched = new List<int>();
            var full = Enumerable.Repeat(1000, All.Length).ToArray();
            var counts = new List<int>();
            for (var t = 0; t < 6; t++)
            {
                Fleece.Touch(Eye, Aim(0.1f, 0), Vector3.UnitZ, OnTable(t).Zone, full, touched, out _, out _);
                counts.Add(touched.Count);
            }
            Assert.Greater(counts[5], counts[0] * 2, string.Join(",", counts));
            CollectionAssert.IsOrdered(counts.Skip(1));
            // узкая глубина не достаёт до того, что широкая гребёнка берёт на скруглении
            var shallow = new ShearZone(true, 0.34f, 0.23f, 0.05f);
            Fleece.Touch(Eye, Aim(0.1f, 0), Vector3.UnitZ, shallow, full, touched, out _, out _);
            Assert.Less(touched.Count, counts[5]);
        }

        [Test] public void GlobalUpgrades_ApplyToEveryToolAndSurviveSwitching()
        {
            var f = OnTable(0);
            var before = f.Balance.Tools.Select(t => { f.TrySelect(t); return (f.ShearUnitsPerSecond, f.Zone.HalfWidth); }).ToArray();
            f.State.Coins = 100;
            Assert.AreEqual(ShopBlock.None, f.Shop.TryBuy(UpgradeIds.ShearSpeed));
            Assert.AreEqual(ShopBlock.None, f.Shop.TryBuy(UpgradeIds.ShearWidth));
            for (var round = 0; round < 2; round++)
                for (var t = 0; t < 6; t++)
                {
                    f.TrySelect(f.Balance.Tools[t]);
                    Assert.AreEqual(before[t].Item1 * 125 / 100, f.ShearUnitsPerSecond);
                    Assert.AreEqual(before[t].Item2 * 1.15f, f.Zone.HalfWidth, 1e-4f);
                }
        }

        /// <summary>Каждый ряд работающих улучшений продаётся по порядку, без денег и повторно не продаётся.</summary>
        [Test] public void Shop_SellsInOrderAndRefusesWithoutChanges()
        {
            foreach (var node in Balance().Catalog.Nodes.Where(n => n.Available))
            {
                var f = new Farm(new SaveData { PlansCompleted = 6, CreditedGrams = 100_000_000_000 }, Balance());
                foreach (var q in node.Requires) if (ToolIds.All.Contains(q.Id)) f.State.Tools.Add(q.Id); else f.State.Upgrades[q.Id] = q.Level;
                if (node.Id == UpgradeIds.Sheep) f.State.Upgrades[UpgradeIds.Pen] = 6;
                foreach (var level in node.Levels)
                {
                    f.State.Coins = level.CostCoins - 1;
                    var before = SaveCodec.Encode(f.State);
                    Assert.AreEqual(ShopBlock.Coins, f.Shop.TryBuy(node.Id), node.Id);
                    Assert.AreEqual(before, SaveCodec.Encode(f.State));
                    f.State.Coins = level.CostCoins;
                    Assert.AreEqual(ShopBlock.None, f.Shop.TryBuy(node.Id), node.Id);
                    Assert.AreEqual((0L, level.Value), (f.State.Coins, f.Shop.Value(node.Id)));
                    Assert.AreNotEqual(ShopBlock.None, f.Shop.TryBuy(node.Id), "double purchase");
                }
                f.State.Coins = 1_000_000_000;
                Assert.AreEqual(ShopBlock.SoldOut, f.Shop.TryBuy(node.Id));
                Assert.AreEqual(1_000_000_000, f.State.Coins);
            }
        }

        [Test] public void CharacterUpgrades_ChangeTheFarm()
        {
            var f = new Farm(new SaveData { Coins = 10_000 }, BalanceConfig.Parse(File.ReadAllText("Assets/Strigal/Data/Resources/balance.json")));
            Assert.AreEqual((5000L, 0L), (f.BagCapacityGrams, f.WalkBonusPercent));
            foreach (var id in new[] { UpgradeIds.Bag, UpgradeIds.WalkSpeed, UpgradeIds.LeadSpeed }) Assert.AreEqual(ShopBlock.None, f.Shop.TryBuy(id));
            Assert.AreEqual((10_000L, 10_000L, 10L), (f.BagCapacityGrams, f.BagRoom, f.WalkBonusPercent));
            f.TryTake(f.State.Sheep[0]);
            Assert.AreEqual(15, f.WalkBonusPercent, "the lead bonus replaces the boots while a sheep is led");
        }

        [Test] public void TestConfig_KeepsToolNumbers()
        {
            var t = BalanceConfig.Parse(Json, true);
            StringAssert.EndsWith("-test", t.Version);
            CollectionAssert.AreEqual(Balance().Tools.Select(x => x.UnitsPerSecond), t.Tools.Select(x => x.UnitsPerSecond));
        }

        [TestCase("\"unitsPerSecond\": 1700", "\"unitsPerSecond\": 0")]
        [TestCase("\"zone\": \"ellipse\"", "\"zone\": \"star\"")]
        [TestCase("\"clipper_pro\"", "\"clipper_gold\"")]
        [TestCase("\"halfWidthMm\"", "\"halfWidthCm\"")]
        [TestCase("\"costCoins\": 90", "\"costCoins\": 0")]
        public void Balance_RejectsBadTools(string from, string to)
        {
            StringAssert.Contains(from, Json);
            Assert.Throws<FormatException>(() => BalanceConfig.Parse(Json.Replace(from, to)));
        }

        /// <summary>
        /// Подсказка прицела для автопроверок: последний оставшийся участок под ней действительно срезается, даже если прицел сбит на 1,5 градуса.
        /// И каждый участок достижим хотя бы при одном повороте стола.
        /// </summary>
        [Test] public void NextAim_AlwaysPointsAtWoolTheToolCanCut([Range(0, 5)] int tool)
        {
            var zone = OnTable(tool).Zone;
            var wool = new int[All.Length];
            var touched = new List<int>();
            var missed = new List<string>();
            foreach (var i in All)
            {
                Array.Clear(wool, 0, wool.Length);
                wool[i] = 500;
                var reachable = false;
                for (var a = 0; a < 360; a += 10)
                {
                    var r = a * Math.PI / 180;
                    var eye = new Vector3((float)Math.Cos(r) * 1.2f, 0.5f, (float)Math.Sin(r) * 1.2f);
                    if (!Fleece.NextAim(eye, Vector3.Normalize(-eye), wool, zone, out var point)) continue;
                    reachable = true;
                    var dir = Vector3.Normalize(point - eye);
                    var right = Vector3.Normalize(Vector3.Cross(Vector3.UnitY, dir));
                    var up = Vector3.Cross(dir, right);
                    foreach (var (x, y) in new[] { (0, 0), (1, 0), (-1, 0), (0, 1), (0, -1) })
                    {
                        Fleece.Touch(eye, Vector3.Normalize(dir + (right * x + up * y) * 0.026f), right, zone, wool, touched, out _, out _);
                        if (touched.Count == 0) { missed.Add(i + "@" + a); break; }
                    }
                }
                Assert.IsTrue(reachable, "segment " + i + " is never offered");
            }
            Assert.IsEmpty(missed, missed.Count + " dead aims: " + string.Join(" ", missed.Take(12)));
        }

        /// <summary>
        /// SHEEP-01 уже прежней овцы, и правила видят глаз игрока растянутым. С обычного места у стола, поворачивая стол,
        /// игрок срезает любой участок любым инструментом, а боту подсказок прицела хватает, чтобы закончить овцу.
        /// </summary>
        [Test] public void SheepCanBeFinishedFromThePlayersPlace([Range(0, 5)] int slot)
        {
            var farm = OnTable(slot);
            var scale = new Vector3(0.218f, 0.306f, 0.577f) / Fleece.Radii;
            var full = Enumerable.Repeat(1000, SheepRecord.WoolSegments).ToArray();
            var wool = new int[SheepRecord.WoolSegments];
            var touched = new List<int>();
            var reached = new HashSet<int>();
            var offered = new HashSet<int>();
            void Look(Vector3 eye, Vector3 dir, int[] on) => Fleece.Touch(eye, dir, Vector3.Normalize(Vector3.Cross(Vector3.UnitY, dir)), farm.Zone, on, touched, out _, out _);
            for (var step = 0; step < 12; step++)
            {
                var turn = Quaternion.CreateFromAxisAngle(Vector3.UnitY, (float)(step * Math.PI / 6));
                // глаз 1,71 м, центр туловища на столе 1,217 м, до оси стола 1,25 м
                var eye = Vector3.Transform(new Vector3(0, 0.493f, 1.25f), turn) / scale;
                for (var yaw = -40; yaw <= 40; yaw += 2)
                    for (var pitch = -60; pitch <= 10; pitch += 2)
                    {
                        var world = Vector3.Transform(new Vector3(0, 0, -1), Quaternion.CreateFromYawPitchRoll(yaw * MathF.PI / 180, pitch * MathF.PI / 180, 0) );
                        Look(eye, Vector3.Normalize(Vector3.Transform(world, turn) / scale), full);
                        reached.UnionWith(touched);
                    }
                foreach (var i in All)
                {
                    Array.Clear(wool, 0, wool.Length);
                    wool[i] = 500;
                    if (!Fleece.NextAim(eye, Vector3.Normalize(-eye), wool, farm.Zone, out var point)) continue;
                    Look(eye, Vector3.Normalize(point - eye), wool);
                    Assert.IsTrue(touched.Contains(i), "aim at segment " + i + " misses, step " + step);
                    offered.Add(i);
                }
            }
            CollectionAssert.IsEmpty(All.Except(reached), "the player can never cut these");
            Assert.Less((wool.Length - offered.Count) * 1000 / wool.Length, 1000 - farm.Balance.CompletionPermille, "too much is left to finish the sheep");
        }
    }
}
