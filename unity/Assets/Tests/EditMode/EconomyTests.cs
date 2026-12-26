using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>ADR-005: сдача делится по порогам планов, результат не зависит от размера партий.</summary>
    public class PlanTests
    {
        /// <summary>Примеры ADR-005 посчитаны от порога 100 кг. Сам порог первого плана — кандидат и может меняться, поэтому здесь он закреплён.</summary>
        static readonly string Json = File.ReadAllText("Assets/Strigal/Data/Resources/balance.json").Replace("\"thresholdGrams\": 50000,", "\"thresholdGrams\": 100000,");
        static BalanceConfig Balance() => BalanceConfig.Parse(Json);
        const long Kg = 1000, T = 1_000_000;

        static (long coins, long rest, long fact, long credited, long plans) All(SaveData s) => (s.Coins, s.CoinRemainderMilli, s.FactGrams, s.CreditedGrams, s.PlansCompleted);

        /// <summary>Сейв с зачётом credited и уже закрытыми планами.</summary>
        static SaveData At(long credited, PlanTable plans)
        {
            var s = new SaveData { CreditedGrams = credited };
            new Ledger(s).Deliver(0, 10, plans);
            return s;
        }

        [TestCase(98 * Kg, 10 * Kg, 140 * Kg, 1)]
        [TestCase(1990 * Kg, 20 * Kg, 2450 * Kg, 2)]
        [TestCase(14_900 * T, 2000 * Kg, 18_600 * T, 5)]
        [TestCase(90 * Kg, 500 * Kg, 4750 * Kg, 2)]
        [TestCase(99_990 * T, 20 * Kg, 100_030 * T, 6)]
        [TestCase(0, 100 * Kg, 100 * Kg, 1)]
        [TestCase(0, 100 * Kg - 1, 100 * Kg - 1, 0)]
        public void Examples(long before, long delivered, long after, long plans)
        {
            var table = Balance().Plans;
            var s = At(before, table);
            new Ledger(s).Deliver(delivered, 10, table);
            Assert.AreEqual((after, delivered, plans), (s.CreditedGrams, s.FactGrams, s.PlansCompleted));
            Assert.AreEqual(delivered * 10, s.Coins * 1000 + s.CoinRemainderMilli);
        }

        [Test] public void AnySplittingGivesTheSameResult()
        {
            var rnd = new Random(20261225);
            var real = Balance().Plans;
            for (var run = 0; run < 3000; run++)
            {
                // половина случаев — случайные пороги, которые на норматив не делятся
                var table = real;
                if (run % 2 == 1)
                {
                    long threshold = 0;
                    table = new PlanTable(Enumerable.Range(1, 6).Select(i => new ProductionPlan("p" + i, threshold += rnd.Next(1, 100_000), rnd.Next(1, 3000), rnd.Next(0, 50))).ToArray());
                }
                var start = run % 2 == 1 ? rnd.Next(0, 1000) : new[] { 0, 99_000, 1_999_000, 59_990_000, 1_199_990_000, 14_999_900_000, 99_999_000_000 }[rnd.Next(7)] + rnd.Next(0, 1000);
                long total = rnd.Next(1, run % 2 == 1 ? 5000 : 200_000), price = rnd.Next(1, 40);
                SaveData whole = At(start, table), split = At(start, table);
                new Ledger(whole).Deliver(total, price, table);
                for (var left = total; left > 0;)
                {
                    var part = rnd.Next(3) == 0 ? 1 : rnd.Next(1, (int)Math.Min(left, 20_000) + 1);
                    new Ledger(split).Deliver(part, price, table);
                    left -= part;
                    if (rnd.Next(10) == 0) split = SaveCodec.Decode(SaveCodec.Encode(split));
                }
                Assert.AreEqual(All(whole), All(split), "run " + run);
            }
        }

        [Test] public void ThresholdNotDivisibleByFactor_IsPassedByLessThanOneGramOfWool()
        {
            var table = new PlanTable(new[] { new ProductionPlan("a", 1000, 7, 0), new ProductionPlan("b", 5000, 3, 0) });
            var s = new SaveData();
            new Ledger(s).Deliver(142, 1, table);
            Assert.AreEqual((994L, 0L), (s.CreditedGrams, s.PlansCompleted));
            new Ledger(s).Deliver(1, 1, table);
            Assert.AreEqual((1001L, 1L), (s.CreditedGrams, s.PlansCompleted));
            new Ledger(s).Deliver(1, 1, table);
            Assert.AreEqual(1004, s.CreditedGrams);
        }

        [Test] public void OneDelivery_CompletesSeveralPlansInOrderAndOnce()
        {
            var table = new PlanTable(Balance().Plans.Plans.Select((p, i) => new ProductionPlan(p.Id, p.ThresholdGrams, p.CreditFactor, 1L << i)));
            var s = new SaveData();
            new Ledger(s).Deliver(3_000 * Kg, 1, table);
            Assert.AreEqual((3L, 3000L + 1 + 2 + 4), (s.PlansCompleted, s.Coins), "bonuses of plans 1–3 are paid once");
            new Ledger(s).Deliver(1, 1, table);
            Assert.AreEqual((3L, 3007L), (s.PlansCompleted, s.Coins));
        }

        [Test] public void ReloadDoesNotRepeatThePlan()
        {
            var b = Balance();
            var f = new Farm(new SaveData { CreditedGrams = 98 * Kg, BagGrams = 5 * Kg }, b);
            f = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), b);
            var d = f.Deliver();
            Assert.AreEqual((0L, 1L, 17 * Kg), (d.PlansBefore, d.PlansAfter, d.CreditedGrams));
            Assert.AreEqual("staff", f.Plan.Id);
            f = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), b);
            Assert.AreEqual(0, f.Deliver().Grams);
            f.State.BagGrams = Kg;
            d = f.Deliver();
            Assert.AreEqual((1L, 1L, 5 * Kg), (d.PlansBefore, d.PlansAfter, d.CreditedGrams));
        }

        [Test] public void OldSave_ClosesReachedPlansWithoutChangingMassOrCoins()
        {
            var f = new Farm(new SaveData { CreditedGrams = 2_500 * Kg, FactGrams = 2_500 * Kg, Coins = 7 }, Balance());
            Assert.AreEqual((7L, 0L, 2_500 * Kg, 2_500 * Kg, 2L), All(f.State));
        }

        [Test] public void AfterTheLastPlan_MassIsNotCut()
        {
            var table = Balance().Plans;
            var s = At(100_000 * T, table);
            Assert.AreEqual(6, s.PlansCompleted);
            new Ledger(s).Deliver(Kg, 10, table);
            Assert.AreEqual(100_002 * T, s.CreditedGrams);
        }

        [Test] public void Overflow_ChangesNothing()
        {
            var table = Balance().Plans;
            var s = At(100_000 * T, table);
            s.CreditedGrams = long.MaxValue - 1999;
            var before = All(s);
            Assert.Throws<OverflowException>(() => new Ledger(s).Deliver(1, 10, table));
            Assert.Throws<OverflowException>(() => new Ledger(new SaveData()).Deliver(long.MaxValue / 100, 10, table));
            Assert.AreEqual(before, All(s));
        }

        [Test] public void Progress_IsNeverRoundedUpToTheGoal()
        {
            Assert.AreEqual("99,99 / 100 кг", Units.Progress(99_999, 100_000, "ru"));
            Assert.AreEqual("1.99 / 2 t", Units.Progress(1_999_999, 2 * T, "en"));
            Assert.AreEqual("99\u00A0999,99 / 100\u00A0000 т", Units.Progress(100_000 * T - 1, 100_000 * T, "ru"));
            Assert.AreEqual(99, Units.Percent(100_000 * T - 1, 100_000 * T));
        }

        [TestCase("\"thresholdGrams\": 2000000,", "\"thresholdGrams\": 100000,")]
        [TestCase("\"thresholdGrams\": 2000000,", "\"thresholdKg\": 2000,")]
        [TestCase("\"creditFactor\": 25,", "\"creditFactor\": 0,")]
        [TestCase("\"id\": \"staff\"", "\"id\": \"probation\"")]
        [TestCase("\"bonusCoins\": 0", "\"bonusCoins\": -1")]
        [TestCase("\"goldYieldFactor\": 10", "\"goldYieldFactor\": 0")]
        public void BadPlans_AreRejected(string from, string to)
        {
            StringAssert.Contains(from, Json);
            Assert.Throws<FormatException>(() => BalanceConfig.Parse(Json.Replace(from, to)));
        }
    }

    public class CatalogTests
    {
        static readonly string Json = File.ReadAllText("Assets/Strigal/Data/Resources/balance.json");
        static BalanceConfig Balance() => BalanceConfig.Parse(Json);
        static CatalogNode Node(string id, params Requirement[] requires) => new CatalogNode(id, "herd", "count", 0, true, new[] { new CatalogLevel(10, 1, 1), new CatalogLevel(20, 2, 3) }, requires);
        static void Rejected(string why, params CatalogNode[] nodes) => StringAssert.Contains(why, Assert.Throws<FormatException>(() => new Catalog(nodes, 6)).Message);

        [Test] public void BadGraphs_AreRejected()
        {
            Assert.AreEqual(2, new Catalog(new[] { Node("a"), Node("b", new Requirement("a", 2)) }, 6).Nodes.Count);
            Rejected("cycle", Node("a", new Requirement("b", 1)), Node("b", new Requirement("a", 1)));
            Rejected("cycle", Node("a", new Requirement("a", 1)));
            Rejected("unknown requirement", Node("a", new Requirement("x", 1)));
            Rejected("does not exist", Node("a"), Node("b", new Requirement("a", 3)));
            Rejected("duplicate", Node("a"), Node("a"));
            StringAssert.Contains("unreachable plan", Assert.Throws<FormatException>(() => new Catalog(new[] { Node("a") }, 2)).Message);
            Rejected("same way", new CatalogNode("a", "herd", "count", 5, true, new[] { new CatalogLevel(1, 6, 1), new CatalogLevel(1, 6, 1) }, new Requirement[0]));
            Rejected("free", new CatalogNode("a", "herd", "count", 5, true, new[] { new CatalogLevel(0, 6, 1) }, new Requirement[0]));
        }

        [Test] public void BaseValues_MatchTheFarm()
        {
            var b = Balance();
            Assert.AreEqual((b.BagCapacityGrams, b.SheepCount, b.RegrowMs), (b.Catalog[UpgradeIds.Bag].BaseValue, b.Catalog[UpgradeIds.Sheep].BaseValue, b.Catalog[UpgradeIds.Pasture].BaseValue));
            Assert.AreEqual(250, b.Catalog[UpgradeIds.Sheep].Levels.Last().Value);
            Assert.AreEqual(250, b.Catalog[UpgradeIds.Pen].Levels.Last().Value);
        }

        /// <summary>С деньгами и планами весь каталог выкупается до конца: ни одна покупка не заперта навсегда.</summary>
        [Test] public void EverythingCanBeBought()
        {
            var b = Balance();
            var s = new SaveData { Coins = long.MaxValue / 2 };
            var shop = new Shop(s, b, everything: true);
            long spent = 0, start = s.Coins;
            for (s.PlansCompleted = 0; s.PlansCompleted < 6; s.PlansCompleted++)
                for (var any = true; any;)
                {
                    any = false;
                    foreach (var n in b.Catalog.Nodes)
                    {
                        if (shop.Check(n.Id) != ShopBlock.None) continue;
                        spent += n.Levels[(int)shop.Level(n.Id)].CostCoins;
                        Assert.AreEqual(ShopBlock.None, shop.TryBuy(n.Id));
                        any = true;
                    }
                }
            foreach (var n in b.Catalog.Nodes) Assert.AreEqual(ShopBlock.SoldOut, shop.Check(n.Id), n.Id);
            Assert.AreEqual(start - spent, s.Coins);
            SaveCodec.Decode(SaveCodec.Encode(s));
        }

        [Test] public void EveryRefusal_HasItsReasonAndChangesNothing()
        {
            var b = Balance();
            var s = new SaveData();
            var game = new Shop(s, b);
            var all = new Shop(s, b, everything: true);
            void Refused(Shop shop, string id, ShopBlock why)
            {
                var before = SaveCodec.Encode(s);
                Assert.AreEqual(why, shop.Check(id), id);
                Assert.AreEqual(why, shop.TryBuy(id), id);
                Assert.AreEqual(before, SaveCodec.Encode(s));
            }
            Refused(game, ToolIds.Mechanical, ShopBlock.Coins);
            s.Coins = 1_000_000;
            // в каталоге всё уже работает, поэтому отказ «ещё не готово» проверяется на каталоге с выключенной строкой
            var text = File.ReadAllText("Assets/Strigal/Data/Resources/balance.json");
            var at = text.IndexOf("\"available\": true", text.IndexOf("\"id\": \"auto_stations\"", StringComparison.Ordinal), StringComparison.Ordinal);
            Refused(new Shop(s, BalanceConfig.Parse(text.Remove(at, 17).Insert(at, "\"available\": false"))), UpgradeIds.AutoStations, ShopBlock.NotReady);
            Refused(game, UpgradeIds.AutoStations, ShopBlock.Plan);
            Refused(all, ToolIds.Pro, ShopBlock.Plan);
            Refused(all, ToolIds.Electric, ShopBlock.Requirement);
            Assert.AreEqual(ToolIds.Mechanical, all.MissingRequirement(ToolIds.Electric).Value.Id);
            s.Upgrades[UpgradeIds.Sheep] = 5;
            Refused(all, UpgradeIds.Sheep, ShopBlock.PenFull);
            Assert.AreEqual(ShopBlock.None, all.TryBuy(UpgradeIds.Pen));
            Assert.AreEqual(ShopBlock.None, all.TryBuy(UpgradeIds.Sheep));
            Assert.AreEqual(ShopBlock.None, game.TryBuy(ToolIds.Mechanical));
            Refused(game, ToolIds.Mechanical, ShopBlock.SoldOut);
        }
    }
}
