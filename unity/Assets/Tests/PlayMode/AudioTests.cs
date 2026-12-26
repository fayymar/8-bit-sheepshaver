using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Gameplay;
using Strigal.World;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace Strigal.Tests.PlayMode
{
    /// <summary>M14: звук создан и слушается настроек, небо есть, заглушек с неизвестным материалом нет.</summary>
    public class AudioTests
    {
        string dir;
        GameRoot root;
        FarmAudio sound;
        float effects, music;

        [UnitySetUp] public IEnumerator SetUp()
        {
            GameRoot.SaveDirectoryOverride = dir = Path.Combine(Path.GetTempPath(), "strigal-audio-" + Guid.NewGuid().ToString("N"));
            yield return SceneManager.LoadSceneAsync("Farm");
            yield return null;
            root = UnityEngine.Object.FindFirstObjectByType<GameRoot>();
            sound = UnityEngine.Object.FindFirstObjectByType<FarmAudio>();
            effects = GameSettings.Effects; music = GameSettings.Music;
        }

        [UnityTearDown] public IEnumerator TearDown()
        {
            GameSettings.SetEffects(effects); GameSettings.SetMusic(music);
            yield return SceneManager.LoadSceneAsync("Farm");
            GameRoot.SaveDirectoryOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }

        [UnityTest] public IEnumerator EveryClipIsAudibleAndNotClipped()
        {
            foreach (var c in sound.Clips.Values)
            {
                var data = new float[c.samples];
                Assert.IsTrue(c.GetData(data, 0));
                Assert.IsFalse(data.Any(float.IsNaN), c.name);
                var peak = data.Max(x => Mathf.Abs(x));
                Assert.IsTrue(peak > 0.01f && peak < 0.99f, c.name + " peak " + peak);
                Assert.Less(Mathf.Abs(data[data.Length - 1]), 0.02f, c.name + " ends with a click");
            }
            Assert.Greater(sound.music.length, 60);
            yield break;
        }

        [UnityTest] public IEnumerator EventsSoundAndSettingsWork()
        {
            GameSettings.SetMusic(0.5f);
            for (var i = 0; i < 5; i++) yield return null;
            Assert.IsTrue(sound.MusicPlaying);
            GameSettings.SetMusic(0);
            yield return null; yield return null;
            Assert.IsFalse(sound.MusicPlaying);
            root.Bus.Publish(new StationUsed(StationIds.Intake, "station.intake_ak45.delivered"));
            Assert.AreEqual("deliver", sound.LastEffect);
            root.Bus.Publish(new MilestoneReached("x"));
            Assert.AreEqual("plan", sound.LastEffect);
            Assert.IsNull(FarmAudio.EffectOf(StationIds.Intake, "station.intake_ak45.used"), "nothing delivered, nothing rings");
        }

        [UnityTest] public IEnumerator SceneHasNoBrokenMaterials()
        {
            foreach (var r in UnityEngine.Object.FindObjectsByType<Renderer>(FindObjectsInactive.Include, FindObjectsSortMode.None))
                foreach (var m in r.sharedMaterials)
                {
                    Assert.IsNotNull(m, r.name + " has no material");
                    StringAssert.DoesNotContain("Error", m.shader.name, r.name);
                    Assert.AreNotEqual("Default-Material", m.name, r.name);
                }
            Assert.IsNotNull(UnityEngine.Object.FindFirstObjectByType<SkyDome>());
            yield break;
        }
    }
}
