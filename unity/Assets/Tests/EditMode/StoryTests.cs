using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.Tests.EditMode
{
    /// <summary>M12: письма, помещение №7 и финалы без сцены.</summary>
    public class StoryTests
    {
        static BalanceConfig Balance => BalanceConfig.Parse(Resources.Load<TextAsset>("balance").text);
        static Farm Done() => new Farm(new SaveData { PlansCompleted = 6, MilestonesGiven = 7, CreditedGrams = 100_000_000_000, FactGrams = 5_000_000_000, Coins = 777 }, Balance);
        static Farm Ready(string ending)
        {
            var f = Done();
            if (ending == EndingIds.Positive) Assert.IsTrue(f.ReadReport());
            if (ending == EndingIds.Secret) { Assert.IsTrue(f.ReadOriginal()); Assert.IsTrue(f.FixUnits()); }
            return f;
        }
        string dir;
        [SetUp] public void SetUp() => dir = Path.Combine(Path.GetTempPath(), "strigal-story-" + Guid.NewGuid().ToString("N"));
        [TearDown] public void TearDown() { if (Directory.Exists(dir)) Directory.Delete(dir, true); }

        [Test] public void Letters_ComeFromProgressInOrder()
        {
            var d = new SaveData();
            var f = new Farm(d, Balance);
            CollectionAssert.AreEqual(new[] { "start" }, f.Mail.Select(l => l.Id));
            d.FactGrams = 1;
            CollectionAssert.AreEqual(new[] { "start", "delivery" }, f.Mail.Select(l => l.Id));
            // план закрыт, но событие ещё не показано: письмо ждёт вместе с ним
            d.PlansCompleted = 1;
            Assert.AreEqual(2, f.Mail.Count());
            Assert.AreEqual("letter_probation", f.TakeMilestone());
            Assert.IsTrue(f.Mail.Any(l => l.Id == "letter_probation"));
            d.CreditedGrams = 5_000_000_000 - 1;
            Assert.IsFalse(f.Mail.Any(l => l.Id == "mass_5000"));
            d.CreditedGrams++;
            Assert.IsTrue(f.Mail.Any(l => l.Id == "mass_5000"));
            var all = Done();
            all.State.Tools.Add(Balance.GoldUnlockTool);
            Assert.AreEqual(Letters.All.Count, all.Mail.Count());
            // у каждого события плана есть письмо
            foreach (var id in Milestones.All(all.Balance.Plans).Where(x => x != Milestones.Door)) Assert.IsTrue(Letters.Known(id), id);
        }

        [Test] public void Letters_AreReadOnceAndCreditNothing()
        {
            var f = Done();
            var before = f.Unread;
            var first = f.Mail.First();
            Assert.IsTrue(f.Read(first));
            Assert.IsFalse(f.Read(first));
            Assert.AreEqual(before - 1, f.Unread);
            Assert.AreEqual((777L, 5_000_000_000L), (f.State.Coins, f.State.FactGrams));
            var fresh = new Farm(new SaveData(), Balance);
            Assert.IsFalse(fresh.Read(Letters.All.Last()), "a letter that has not arrived cannot be read");
        }

        [Test] public void Texts_ExistInBothLanguagesWithoutRemovedMechanics()
        {
            foreach (var lang in Localizer.Languages)
            {
                var t = Localizer.ParseTable(Resources.Load<TextAsset>("Localization/" + lang).text);
                foreach (var l in Letters.All) foreach (var part in new[] { "from", "title", "text" }) Assert.IsTrue(t.ContainsKey("letter." + l.Id + "." + part), lang + " " + l.Id + " " + part);
                foreach (var e in EndingIds.All) foreach (var part in new[] { "name", "about", "1", "2", "3" }) Assert.IsTrue(t.ContainsKey("ending." + e + "." + part), lang + " " + e + " " + part);
                foreach (var kv in t.Where(k => k.Key.StartsWith("letter.") || k.Key.StartsWith("room.") || k.Key.StartsWith("ending.")))
                    foreach (var old in new[] { "комбо", "чист", "задани", "пород", "долг", "combo", " quest", "breed", "debt", "{имя}", "|" }) StringAssert.DoesNotContain(old, kv.Value.ToLowerInvariant(), kv.Key);
                // секретный финал заранее не называется
                foreach (var key in new[] { "gallery.title", "gallery.closed", "room.machine.text", "room.terminal.text", "room.desk.text" }) StringAssert.DoesNotContain(t["ending.secret.name"], t[key]);
            }
        }

        [Test] public void Room_IsClosedUntilAllPlans()
        {
            var f = new Farm(new SaveData { PlansCompleted = 5, MilestonesGiven = 5, CreditedGrams = 99_999_999_999 }, Balance);
            Assert.IsFalse(f.CanEnterRoom);
            Assert.IsFalse(f.ReadReport() || f.ReadOriginal() || f.FixUnits());
            foreach (var e in EndingIds.All) Assert.IsFalse(f.Finish(e), e);
            Assert.AreEqual("", f.State.Ending);
        }

        [Test] public void Endings_NeedTheirClues()
        {
            var f = Done();
            Assert.IsFalse(f.CanFinish(EndingIds.Positive), "the report is not read");
            Assert.IsFalse(f.CanFinish(EndingIds.Secret));
            Assert.IsFalse(f.FixUnits(), "the original is not read");
            f.ReadOriginal();
            Assert.IsFalse(f.CanFinish(EndingIds.Secret), "the units are not fixed");
            f.FixUnits();
            Assert.IsTrue(f.CanFinish(EndingIds.Secret));
            Assert.IsFalse(f.CanFinish("other"));
            foreach (var e in new[] { EndingIds.Neutral, EndingIds.Negative, EndingIds.Stay }) Assert.IsTrue(Done().CanFinish(e), e);
        }

        [Test] public void Ending_IsExactlyOneAndCreditsNothing([Values("positive", "neutral", "negative", "stay", "secret")] string ending)
        {
            var f = Ready(ending);
            Assert.IsTrue(f.Finish(ending));
            foreach (var e in EndingIds.All) Assert.IsFalse(f.Finish(e), e);
            Assert.AreEqual(ending, f.State.Ending);
            Assert.AreEqual((777L, 5_000_000_000L, 100_000_000_000L), (f.State.Coins, f.State.FactGrams, f.State.CreditedGrams));
            Assert.IsFalse(f.CanEnterRoom);
            var back = SaveCodec.Decode(SaveCodec.Encode(f.State));
            Assert.AreEqual(ending, back.Ending);
            CollectionAssert.AreEqual(f.State.Room, back.Room);
            Assert.IsTrue(new Farm(back, Balance).Ended);
        }

        [Test] public void Save_RejectsImpossibleStory()
        {
            string Broken(string from, string to) { var s = SaveCodec.Encode(Ready(EndingIds.Secret).State); StringAssert.Contains(from, s.Replace(" ", "")); return s.Replace(" ", "").Replace(from, to); }
            Assert.Throws<FormatException>(() => SaveCodec.Decode(Broken("\"ending\":\"\"", "\"ending\":\"other\"")));
            Assert.Throws<FormatException>(() => SaveCodec.Decode(Broken("\"ending\":\"\"", "\"ending\":\"positive\"")), "no report");
            Assert.Throws<FormatException>(() => SaveCodec.Decode(Broken("\"original\",", "")), "units without the original");
            Assert.Throws<FormatException>(() => SaveCodec.Decode(Broken("\"original\"", "\"lamp\"")));
        }

        [Test] public void Meta_SurvivesNewGameAndDamage()
        {
            var store = new MetaStore(dir);
            Assert.AreEqual(0, store.Load().Endings.Count);
            var m = new MetaData { LastDog = true };
            m.Endings.Add(EndingIds.Stay);
            Assert.IsTrue(store.Save(m));
            var saves = new SaveService(dir);
            saves.Save(Done().State);
            saves.Archive();
            Assert.AreEqual(SaveState.Missing, saves.Load().State);
            Assert.IsTrue(File.Exists(saves.MainPath + ".previous"), "the old run is kept");
            Assert.IsTrue(store.Load().Endings.Contains(EndingIds.Stay) && store.Load().LastDog);
            m.Endings.Add(EndingIds.Neutral);
            store.Save(m);
            File.WriteAllText(store.MainPath, "{");
            CollectionAssert.AreEqual(new[] { EndingIds.Stay }, store.Load().Endings, "the copy is used");
            store.Save(m);
            Assert.IsTrue(File.Exists(store.MainPath + ".aside-1"), "the broken file is not lost");
            Assert.AreEqual(2, store.Load().Endings.Count);
            File.WriteAllText(store.MainPath, "{\"schemaVersion\":99}");
            Assert.IsFalse(store.Save(m), "a newer gallery is not overwritten");
        }

        [Test] public void Credits_AreTheSameInGameAndNextToIt() =>
            Assert.AreEqual(File.ReadAllText("Assets/StreamingAssets/CREDITS.txt").Replace("\r", ""), Resources.Load<TextAsset>("Credits").text.Replace("\r", ""));
    }
}
