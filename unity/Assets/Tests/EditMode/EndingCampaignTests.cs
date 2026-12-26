using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>
    /// M16: вся игра на настоящих правилах от новой фермы до каждого из пяти финалов. Пять отдельных прохождений;
    /// сейв записывается на диск и читается после каждого плана. Это прогон правил без графики, а не игра человека.
    /// Работников никто не водит и золото не стрижёт, поэтому прогон в несколько раз длиннее игры: её длительность считает симулятор.
    /// </summary>
    public class EndingCampaignTests
    {
        static BalanceConfig Balance() => AutoTests.Balance();

        [Test] public void WholeGame_FromNewFarmToEnding([Values(EndingIds.Positive, EndingIds.Neutral, EndingIds.Negative, EndingIds.Stay, EndingIds.Secret)] string ending)
        {
            var dir = Path.Combine(Path.GetTempPath(), "strigal-campaign-" + Guid.NewGuid().ToString("N"));
            var saves = new SaveService(dir);
            var gallery = new MetaStore(dir);
            Farm Reload(Farm f)
            {
                Assert.IsTrue(saves.Save(f.State));
                var r = saves.Load();
                Assert.AreEqual(SaveState.Ok, r.State);
                return new Farm(r.Data, Balance());
            }
            try
            {
                var run = new AutoTests.Run(new Farm(new SaveData { GoldRandom = 11 + EndingIds.All.ToList().IndexOf(ending) }, Balance()));
                const long step = 500;
                var all = Enumerable.Range(0, SheepRecord.WoolSegments).ToArray();
                long wait = 0, plans = 0, spent = 0;
                while (!run.F.DoorOpen)
                {
                    Assert.Less(run.Ms, 40L * 3_600_000, "stuck at plan " + (plans + 1));
                    run.Step(step);
                    var f = run.F;
                    foreach (var letter in f.Mail.Where(l => !f.IsRead(l)).ToArray()) Assert.IsTrue(f.Read(letter));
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
                    if (run.Ms % 5000 == 0)
                    {
                        var node = f.Balance.Catalog.Nodes.Where(n => f.Shop.Check(n.Id) == ShopBlock.None).OrderBy(n => n.Levels[(int)f.Shop.Level(n.Id)].CostCoins).FirstOrDefault();
                        if (node != null) { spent += f.State.Coins; Assert.AreEqual(ShopBlock.None, f.TryBuy(node.Id)); spent -= f.State.Coins; }
                    }
                    if (!f.DoorOpen) foreach (var e in EndingIds.All) Assert.IsFalse(f.CanFinish(e), "no ending before the door");
                    while (f.TakeMilestone() != null) { }
                    if (f.State.PlansCompleted == plans) continue;
                    plans = f.State.PlansCompleted;
                    run.F = Reload(f);
                    wait = 0;
                }
                var end = run.F;
                Assert.AreEqual(end.State.FactGrams * end.Balance.PriceCoinsPerKg, (end.State.Coins + spent) * 1000 + end.State.CoinRemainderMilli);
                if (ending == EndingIds.Positive) { Assert.IsFalse(end.CanFinish(ending), "the report comes first"); Assert.IsTrue(end.ReadReport()); }
                if (ending == EndingIds.Secret)
                {
                    Assert.IsFalse(end.FixUnits());
                    Assert.IsTrue(end.ReadOriginal());
                    end = Reload(end);
                    Assert.IsFalse(end.CanFinish(ending));
                    Assert.IsTrue(end.FixUnits());
                }
                end = Reload(end);
                Assert.IsTrue(end.Finish(ending));
                Assert.IsFalse(EndingIds.All.Any(end.CanFinish), "one ending per game");
                var meta = gallery.Load();
                Assert.IsTrue(meta.Endings.Add(ending) && gallery.Save(meta));
                Assert.AreEqual(ending, Reload(end).State.Ending);
                saves.Archive();
                Assert.AreEqual(SaveState.Missing, saves.Load().State);
                Assert.IsTrue(gallery.Load().Endings.Contains(ending), "the gallery outlives the game");
                Console.WriteLine("ending=" + ending + " game_minutes=" + run.Ms / 60000 + " letters=" + end.State.LettersRead.Count + " sheep=" + end.State.Sheep.Count);
            }
            finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
        }
    }
}
