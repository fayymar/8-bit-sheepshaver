using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Gameplay;
using Strigal.UI;
using Strigal.World;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace Strigal.Tests.PlayMode
{
    /// <summary>M12 на сцене: помещение №7, пять финалов настоящими кнопками, почта и новая игра.</summary>
    public class RoomTests
    {
        sealed class FakeCursor : ICursorLock
        {
            public bool IsLocked { get; set; }
            public void Request() => IsLocked = true;
            public void Release() => IsLocked = false;
        }

        readonly InputTestFixture input = new InputTestFixture();
        GameRoot root;
        PlaySession session;
        PlayerController player;
        Hud hud;
        StoryScreen story;
        RoomSeven room;
        FarmBot bot;
        string dir;

        [UnitySetUp] public IEnumerator SetUp()
        {
            input.Setup();
            dir = Path.Combine(Path.GetTempPath(), "strigal-room-" + Guid.NewGuid().ToString("N"));
            GameRoot.SaveDirectoryOverride = dir;
            Time.captureDeltaTime = 1f / 60f;
            yield break;
        }

        [UnityTearDown] public IEnumerator TearDown()
        {
            Time.captureDeltaTime = 0;
            bot?.Dispose();
            yield return SceneManager.LoadSceneAsync("Farm");
            GameRoot.SaveDirectoryOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            input.TearDown();
        }

        void Find()
        {
            T One<T>() where T : UnityEngine.Object => UnityEngine.Object.FindFirstObjectByType<T>();
            root = One<GameRoot>(); session = One<PlaySession>(); player = One<PlayerController>(); hud = One<Hud>(); story = One<StoryScreen>(); room = One<RoomSeven>();
            session.CursorLock = new FakeCursor();
            bot = new FarmBot(root, session, player, One<Interactor>(), One<Herd>(), One<ShearController>(), One<ShopScreen>());
        }

        IEnumerator Load(bool done)
        {
            if (done) new SaveService(dir).Save(new SaveData { PlansCompleted = 6, MilestonesGiven = 7, CreditedGrams = 100_000_000_000, FactGrams = 5_000_000_000, Coins = 777 });
            yield return SceneManager.LoadSceneAsync("Farm");
            Find();
            yield return null;
        }

        IEnumerator Play()
        {
            session.RequestPlay();
            for (var i = 0; i < 5; i++) yield return null;
            Assert.AreEqual(PlayState.Playing, session.State);
        }

        [UnityTest, Timeout(300000)] public IEnumerator Ending_PlaysAndReturnsToMenu([Values("positive", "neutral", "negative", "stay", "secret")] string id)
        {
            yield return Load(true);
            yield return Play();
            yield return bot.EndingCycle(id, story, id == EndingIds.Positive);
            Assert.IsNull(bot.Error);
            Assert.AreEqual(id, new SaveService(dir).Load().Data.Ending);
            CollectionAssert.AreEqual(new[] { id }, new MetaStore(dir).Load().Endings);
            Assert.IsTrue(story.CreditsDrawn, "текст титров виден");
            yield return bot.Click(story.CreditsBackRect);
            bot.Dispose();
            for (var i = 0; i < 10; i++) yield return null;
            Find();
            yield return null;
            Assert.IsTrue(hud.MenuVisible && root.Farm.Ended);
            Assert.IsFalse(hud.PlayButton.interactable);
            session.RequestPlay();
            yield return null;
            Assert.AreEqual(PlayState.Paused, session.State, "a finished run does not continue");
            root.NewGame();
            bot.Dispose();
            for (var i = 0; i < 10; i++) yield return null;
            Find();
            Assert.AreEqual((0L, 0L, ""), (root.Data.FactGrams, root.Data.PlansCompleted, root.Data.Ending));
            Assert.IsTrue(root.Meta.Endings.Contains(id), "the gallery stays");
            Assert.IsTrue(File.Exists(Path.Combine(dir, "strigal_save.json.previous")));
            yield return Play();
        }

        [UnityTest] public IEnumerator Room_IsClosedAndFarmWaitsInside()
        {
            yield return Load(false);
            yield return Play();
            room.Enter();
            Assert.IsFalse(session.Indoors, "closed before the last plan");
            bot.Dispose();
            yield return Load(true);
            yield return Play();
            var s = root.Data.Sheep[0];
            Array.Clear(s.Wool, 0, s.Wool.Length);
            s.State = SheepState.Growing; s.RegrowMsLeft = 60_000;
            var led = root.Data.Sheep[1];
            Assert.IsTrue(root.Farm.TryTake(led));
            room.Enter();
            Assert.IsTrue(session.Indoors && root.Farm.Led == null, "the sheep on the lead stays outside");
            for (var i = 0; i < 240; i++) yield return null;
            Assert.AreEqual(60_000, s.RegrowMsLeft, "the farm waits");
            Assert.Greater(player.transform.position.y, -40.2f, "the player stands on the floor");
            // пауза и продолжение внутри
            session.Pause(); yield return null;
            yield return Play();
            Assert.IsTrue(session.Indoors);
            room.Leave();
            for (var i = 0; i < 240; i++) yield return null;
            Assert.Less(s.RegrowMsLeft, 57_000, "the farm goes on");
            Assert.AreEqual("", root.Data.Ending);
            Assert.AreEqual(0, new MetaStore(dir).Load().Endings.Count);
        }

        [UnityTest] public IEnumerator Mail_OpensReadsAndCloses()
        {
            yield return Load(true);
            yield return Play();
            var unread = root.Farm.Unread;
            Assert.Greater(unread, 5);
            yield return bot.Press(Key.L);
            Assert.AreEqual("mail", story.Showing);
            Assert.AreEqual(unread - 1, root.Farm.Unread, "the first unread letter is open");
            foreach (var l in root.Farm.Mail.ToList()) story.Open(l.Id);
            Assert.AreEqual(0, root.Farm.Unread);
            yield return bot.Press(Key.L);
            yield return bot.Frames(5);
            Assert.AreEqual(("", PlayState.Playing), (story.Showing, session.State));
            root.Save();
            Assert.AreEqual(root.Data.LettersRead.Count, new SaveService(dir).Load().Data.LettersRead.Count);
        }

        [UnityTest] public IEnumerator Gallery_HidesClosedEndings()
        {
            var m = new MetaData();
            m.Endings.Add(EndingIds.Stay);
            new MetaStore(dir).Save(m);
            yield return Load(false);
            story.OpenGallery();
            yield return null;
            var texts = story.GetComponentsInChildren<UnityEngine.UI.Text>().Select(t => t.text).ToArray();
            CollectionAssert.Contains(texts, root.Text["ending.stay.name"]);
            CollectionAssert.DoesNotContain(texts, root.Text["ending.secret.name"]);
            Assert.AreEqual(4, texts.Count(t => t == "???"));
            Assert.IsFalse(hud.MenuVisible);
            story.Play(EndingIds.Stay, true);
            for (var i = 0; i < 3; i++) { yield return null; story.Next(); }
            Assert.AreEqual("gallery", story.Showing, "the replay returns to the gallery");
            Assert.AreEqual("", root.Data.Ending);
            Assert.IsFalse(session.Blocked);
        }
    }
}
