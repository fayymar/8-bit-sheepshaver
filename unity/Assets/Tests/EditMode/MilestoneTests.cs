using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>M10: события планов, дверь №7 и вся кампания по настоящим правилам.</summary>
    public class MilestoneTests
    {
        static readonly string[] Expected = { "letter_probation", "letter_staff", "letter_brigadier", "letter_section_chief", "letter_production_manager", "letter_director", "door_7" };

        static List<string> TakeAll(Farm f)
        {
            var list = new List<string>();
            for (var id = f.TakeMilestone(); id != null; id = f.TakeMilestone()) list.Add(id);
            return list;
        }

        [Test] public void Order_IsFixed()
        {
            Assert.AreEqual(Expected, Milestones.All(AutoTests.Balance().Plans).ToArray());
            Assert.AreEqual(new[] { 50_000L, 2_000_000, 60_000_000, 1_200_000_000, 15_000_000_000, 100_000_000_000 }, AutoTests.Balance().Plans.Plans.Select(p => p.ThresholdGrams).ToArray());
            Assert.AreEqual(100_000_000_000L, AutoTests.Balance().Plans.Plans[5].ThresholdGrams, "door 7 opens at 100 000 t");
        }

        [Test] public void EachPlan_GivesItsEventOnce()
        {
            var f = new Farm(new SaveData(), AutoTests.Balance());
            var given = new List<string>();
            Assert.IsNull(f.TakeMilestone());
            for (var i = 0; i < 6; i++)
            {
                Assert.IsFalse(f.DoorOpen);
                // без одного грамма до порога ничего не происходит
                f.State.CreditedGrams = f.Plan.ThresholdGrams - 1;
                f = Reload(f);
                Assert.IsNull(f.NextMilestone, "plan " + (i + 1));
                f.State.BagGrams = 1;
                f.Deliver();
                Assert.AreEqual(i + 1, f.State.PlansCompleted);
                Assert.AreEqual(Expected[i], f.NextMilestone);
                f = Reload(f);
                Assert.AreEqual(Expected[i], f.NextMilestone, "not lost by a reload before it is shown");
                given.AddRange(TakeAll(f));
                f = Reload(f);
                Assert.IsNull(f.NextMilestone, "not repeated after a reload");
            }
            Assert.AreEqual(Expected, given.ToArray());
            Assert.IsTrue(f.DoorOpen);
            // после конца игра продолжается, дверь остаётся открытой, событий больше нет
            f.State.BagGrams = 5000;
            Assert.AreEqual(50, f.Deliver().Coins);
            Assert.IsNull(f.TakeMilestone());
            Assert.IsTrue(Reload(f).DoorOpen);
        }

        [Test] public void OneHugeDelivery_GivesAllEventsInOrder()
        {
            var f = new Farm(new SaveData { BagGrams = 100_000_000 }, AutoTests.Balance());
            var d = f.Deliver();
            Assert.AreEqual((0L, 6L), (d.PlansBefore, d.PlansAfter));
            Assert.AreEqual(Expected, TakeAll(f).ToArray());
        }

        [Test] public void OldSave_GetsItsMissedEvents()
        {
            var f = new Farm(new SaveData { PlansCompleted = 2, CreditedGrams = 3_000_000 }, AutoTests.Balance());
            var old = SaveCodec.Encode(f.State).Replace("\"schemaVersion\": " + SaveData.CurrentSchema, "\"schemaVersion\": 7").Replace("  \"milestonesGiven\": 0,\n", "");
            StringAssert.DoesNotContain("milestonesGiven", old);
            f = new Farm(SaveCodec.Decode(old), AutoTests.Balance());
            Assert.AreEqual(Expected.Take(2).ToArray(), TakeAll(f).ToArray());
        }

        [Test] public void EveryPlan_OpensSomethingNew_AndNothingEarly()
        {
            for (var plan = 1; plan <= 6; plan++)
            {
                var f = new Farm(new SaveData { PlansCompleted = plan - 1, Coins = 100_000_000 }, AutoTests.Balance());
                Assert.Greater(f.OpenedBy(plan), 0, "plan " + plan);
                foreach (var node in f.Balance.Catalog.Nodes)
                    for (var guard = 0; f.TryBuy(node.Id) == ShopBlock.None; guard++) Assert.Less(guard, 1000);
                foreach (var node in f.Balance.Catalog.Nodes)
                    for (var l = 0; l < f.Shop.Level(node.Id); l++) Assert.LessOrEqual(node.Levels[l].Plan, plan, node.Id);
            }
        }

        /// <summary>
        /// Вся кампания с нуля до двери №7 на настоящих правилах фермы и магазина, без работников и золота: медленный игрок стрижёт сам,
        /// покупает самое дешёвое, автоцех работает. Время здесь не баланс, а доказательство, что путь есть без единого тупика.
        /// </summary>
        [Test] public void Campaign_FromNothingToTheDoor()
        {
            var r = new AutoTests.Run(new Farm(new SaveData { GoldRandom = 7 }, AutoTests.Balance()));
            var given = new List<string>();
            var log = new List<string>();
            long spent = 0, wait = 0, plans = 0;
            const long step = 500;
            var all = Enumerable.Range(0, SheepRecord.WoolSegments).ToArray();
            while (!r.F.DoorOpen)
            {
                Assert.Less(r.Ms, 40L * 3_600_000, "stuck at plan " + (plans + 1));
                r.Step(step);
                var f = r.F;
                if (wait > 0) wait -= step;
                else if (f.OnTable == null)
                {
                    var s = f.State.Sheep.FirstOrDefault(x => x.State == SheepState.ReadyNormal && !x.Golden);
                    if (s != null) { Assert.IsTrue(f.TryTake(s) && f.TryLead(s) && f.TryPlace()); wait = 15_000; }
                }
                else
                {
                    var c = f.Cut(all, f.ShearUnitsPerSecond * step / 1000);
                    if (c.BagFull || c.Finished && f.BagRoom < f.Balance.SheepYieldGrams) { f.Deliver(); wait = 15_000; }
                }
                if (r.Ms % 5000 == 0)
                    foreach (var node in f.Balance.Catalog.Nodes.Where(n => f.Shop.Check(n.Id) == ShopBlock.None).OrderBy(n => n.Levels[(int)f.Shop.Level(n.Id)].CostCoins).Take(1).ToArray())
                    {
                        spent += f.State.Coins;
                        Assert.AreEqual(ShopBlock.None, f.TryBuy(node.Id));
                        spent -= f.State.Coins;
                    }
                Assert.AreEqual(f.State.FactGrams * f.Balance.PriceCoinsPerKg, (f.State.Coins + spent) * 1000 + f.State.CoinRemainderMilli);
                if (f.State.PlansCompleted == plans) continue;
                plans = f.State.PlansCompleted;
                log.Add(plans + ":" + r.Ms / 60000);
                given.AddRange(TakeAll(f));
                r.F = Reload(f);
                wait = 0;
            }
            Assert.AreEqual(Expected, given.ToArray());
            Assert.GreaterOrEqual(r.F.State.CreditedGrams, 100_000_000_000L);
            Console.WriteLine("campaign minutes by plan " + string.Join(" ", log) + " sheep=" + r.F.State.Sheep.Count + " autos=" + r.F.AutoStations);
        }

        static Farm Reload(Farm f) => new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), AutoTests.Balance());
    }
}
