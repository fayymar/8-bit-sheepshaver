using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.World;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace Strigal.Tests.PlayMode
{
    /// <summary>M11: шесть видов фермы. Вид выводится из прогресса, проходы свободны, овцы и шерсть не меняются.</summary>
    public class LookTests
    {
        sealed class FakeCursor : ICursorLock
        {
            public bool IsLocked { get; set; }
            public void Request() => IsLocked = true;
            public void Release() => IsLocked = false;
        }

        GameRoot root;
        PlaySession session;
        PlayerController player;
        Interactor interactor;
        Herd herd;
        FarmLook look;
        Routes routes;
        string dir;

        [UnitySetUp] public IEnumerator SetUp()
        {
            dir = Path.Combine(Path.GetTempPath(), "strigal-look-" + Guid.NewGuid().ToString("N"));
            GameRoot.SaveDirectoryOverride = dir;
            Time.captureDeltaTime = 1f / 60f;
            yield break;
        }

        [UnityTearDown] public IEnumerator TearDown()
        {
            Time.captureDeltaTime = 0;
            GameRoot.LookTestOverride = null;
            yield return SceneManager.LoadSceneAsync("Farm");
            GameRoot.SaveDirectoryOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }

        IEnumerator Load()
        {
            yield return SceneManager.LoadSceneAsync("Farm");
            root = UnityEngine.Object.FindFirstObjectByType<GameRoot>();
            session = UnityEngine.Object.FindFirstObjectByType<PlaySession>();
            player = UnityEngine.Object.FindFirstObjectByType<PlayerController>();
            interactor = UnityEngine.Object.FindFirstObjectByType<Interactor>();
            herd = UnityEngine.Object.FindFirstObjectByType<Herd>();
            look = UnityEngine.Object.FindFirstObjectByType<FarmLook>();
            routes = UnityEngine.Object.FindFirstObjectByType<Routes>();
            session.CursorLock = new FakeCursor();
            yield return null;
        }

        IEnumerator Frames(int n) { for (var i = 0; i < n; i++) yield return null; }

        static readonly (string Id, Vector3 From, Vector3 Aim)[] Points =
        {
            (StationIds.Pen, new Vector3(-3.4f, 0.05f, 4), new Vector3(-5, 0.9f, 4)),
            (StationIds.Table, new Vector3(0, 0.1f, 5.6f), new Vector3(0, 0.7f, 7)),
            (StationIds.Intake, new Vector3(9, 0.05f, 4.8f), new Vector3(9, 1, 7)),
            (StationIds.Shop, new Vector3(5.4f, 0.05f, -3), new Vector3(7.5f, 1, -3)),
            (StationIds.GoldTable, new Vector3(-2.9f, 0.1f, -4), new Vector3(-2.9f, 0.7f, -5.4f)),
            (StationIds.Door, new Vector3(9.6f, 0.05f, -9.5f), new Vector3(12.5f, 1.2f, -9.5f)),
        };
        // главные проходы игрока: прямые отрезки между точками
        static readonly Vector3[] Walk =
        {
            new Vector3(0, 0, -10), new Vector3(0, 0, 4), new Vector3(-3.4f, 0, 4), new Vector3(0, 0, 4), new Vector3(9, 0, 4.8f), new Vector3(5.4f, 0, 1), new Vector3(5.4f, 0, -3),
            new Vector3(0, 0, -10), new Vector3(9.6f, 0, -9.5f), new Vector3(5.4f, 0, -3), new Vector3(0, 0, 4), new Vector3(-2.9f, 0, -3.6f), new Vector3(0, 0, -10),
        };

        [UnityTest] public IEnumerator EveryStage_KeepsPassagesStationsSheepAndWool()
        {
            GameRoot.LookTestOverride = true;
            yield return Load();
            session.RequestPlay();
            yield return Frames(3);
            Assert.AreEqual(PlayState.Playing, session.State);
            var shapes = new System.Collections.Generic.HashSet<string>();
            for (var stage = 0; stage < FarmLook.Stages; stage++)
            {
                var ids = root.Data.Sheep.Select(s => s.Id).ToArray();
                root.Data.BagGrams = 1234;
                var produced = root.Farm.State.FactGrams;
                root.ShowStage(stage);
                yield return Frames(40);
                Assert.AreEqual(stage, look.Stage);
                Assert.IsTrue(shapes.Add(look.ground.sharedMaterial.name + "|" + string.Join(",", look.pieces.Where(p => p.thing.activeSelf).Select(p => p.thing.name))), "stage " + stage + " looks like another one");
                CollectionAssert.IsSubsetOf(ids, root.Data.Sheep.Select(s => s.Id), "a sheep is lost at stage " + stage);
                Assert.AreEqual(1234, root.Data.BagGrams);
                Assert.GreaterOrEqual(root.Farm.State.FactGrams, produced);

                for (var i = 1; i < Walk.Length; i++)
                {
                    Vector3 a = Walk[i - 1], d = Walk[i] - a;
                    foreach (var h in Physics.CapsuleCastAll(a + Vector3.up * 0.42f, a + Vector3.up * 1.5f, 0.3f, d.normalized, d.magnitude, ~(1 << 2), QueryTriggerInteraction.Ignore))
                        if (h.collider.GetComponentInParent<SheepActor>() == null) Assert.Fail("stage " + stage + ": " + h.collider.name + " in " + h.collider.transform.parent.name + " blocks the way " + a + " → " + Walk[i]);
                }
                foreach (var p in Points)
                {
                    var eye = p.From + Vector3.up * 1.65f;
                    var d = p.Aim - eye;
                    player.Teleport(p.From, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg, -Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg);
                    var seen = false;
                    // овца или собака может пройти перед игроком: точка обязана вернуться сама. Золотой стол появляется с первой золотой овцой
                    if (p.Id == StationIds.GoldTable && !herd.goldTable.gameObject.activeInHierarchy) continue;
                    for (var i = 0; i < 900 && !seen; i++) { yield return null; seen = interactor.Target != null && interactor.Target.stationId == p.Id; }
                    Assert.IsTrue(seen, "stage " + stage + ": " + p.Id + " cannot be used");
                }
                // дорога собаки и работников есть до каждой точки, и каждый её отрезок свободен
                foreach (var goal in Points.Select(p => p.From).Concat(herd.crew.posts.Where(p => p.gameObject.activeInHierarchy).Select(p => p.standing)))
                {
                    var from = new Vector3(0, 0, -9);
                    var way = routes.Find(from, goal);
                    Assert.Less(way.Zip(way.Skip(1), Vector3.Distance).Sum(), 90, "stage " + stage + ": no way to " + goal);
                    foreach (var to in way)
                    {
                        var d = to - from;
                        if (d.magnitude > 0.1f && Physics.SphereCast(from + Vector3.up * 0.5f, 0.27f, d.normalized, out var hit, d.magnitude, ~(1 << 2), QueryTriggerInteraction.Ignore) && hit.collider.GetComponentInParent<SheepActor>() == null)
                            Assert.Fail("stage " + stage + ": the way to " + goal + " goes through " + hit.collider.name + " in " + hit.collider.transform.parent.name);
                        from = to;
                    }
                }
            }
        }

        [UnityTest] public IEnumerator LoadedGame_LooksTheWayItWasSaved()
        {
            yield return Load();
            for (var stage = 0; stage <= 6; stage++)
            {
                root.Data.PlansCompleted = stage;
                root.Data.Upgrades[UpgradeIds.Pasture] = Math.Min(5, stage + 1);
                yield return Frames(30);
                string Shape() => look.Stage + "|" + look.ground.sharedMaterial.name + "|" + string.Join(",", look.pieces.Where(p => p.thing.activeSelf).Select(p => p.thing.name));
                var before = Shape();
                root.Save();
                yield return Load();
                Assert.AreEqual(before, Shape(), "after loading with " + stage + " plans done");
                Assert.AreEqual(FarmLook.StageFor(stage), look.Stage);
            }
        }

        /// <summary>Новая постройка на месте игрока не зажимает его и становится твёрдой, когда он отходит.</summary>
        [UnityTest] public IEnumerator NewBuilding_DoesNotTrapThePlayer()
        {
            GameRoot.LookTestOverride = true;
            yield return Load();
            session.RequestPlay();
            root.ShowStage(1);
            yield return Frames(30);
            var lantern = look.pieces.Single(p => p.thing.name == "Look3_Brigade").thing.transform.Find("Lantern");
            player.Teleport(lantern.position + new Vector3(0.05f, 0.05f, 0), 0, 0);
            yield return Frames(5);
            root.ShowStage(2);
            yield return Frames(30);
            var post = lantern.GetComponent<Collider>();
            Assert.IsTrue(post.isTrigger, "the player stands here");
            player.Teleport(new Vector3(0, 0.05f, -9), 0, 0);
            yield return Frames(30);
            Assert.IsFalse(post.isTrigger);
        }

        /// <summary>«Пушистая» шуба — только вид: участки, шерсть и форма остриженной овцы те же.</summary>
        [UnityTest] public IEnumerator CurlyWool_ChangesOnlyTheLook()
        {
            yield return Load();
            var was = root.CurlyWool;
            var actor = herd.ViewOf(herd.Agents[0]);
            var mesh = actor.fleece.GetComponent<MeshFilter>().sharedMesh;
            root.SetCurlyWool(false);
            yield return Frames(2);
            var plain = mesh.bounds.size;
            var vertices = mesh.vertexCount;
            var wool = (int[])actor.Record.Wool.Clone();
            root.SetCurlyWool(true);
            yield return Frames(2);
            Assert.IsTrue(actor.fleece.Curly);
            Assert.Greater(mesh.vertexCount, vertices * 2);
            Assert.Greater(mesh.bounds.size.x, plain.x + 0.05f, "clearly thicker");
            CollectionAssert.AreEqual(wool, actor.Record.Wool);
            for (var i = 0; i < SheepRecord.WoolSegments; i++) actor.Record.Wool[i] = 0;
            yield return Frames(2);
            for (var i = 0; i < SheepRecord.WoolSegments; i++) Assert.AreEqual(0, actor.fleece.Shown(i));
            mesh.RecalculateBounds();
            Assert.LessOrEqual(mesh.bounds.size.x, plain.x, "no curl is left on a shorn sheep");
            root.SetCurlyWool(was);
        }
    }
}
