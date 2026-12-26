using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace Strigal.Tests.EditMode
{
    public class AssetTests
    {
        /// <summary>SHEARS-01: размеры и подвижные половины исходника, текст MIT попадает в сборки.</summary>
        [Test] public void Shears01_KeepsSourceSizeAndNotice()
        {
            var model = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Strigal/Art/SHEARS-01/SHEARS-01.fbx");
            var parts = model.GetComponentsInChildren<MeshRenderer>();
            CollectionAssert.AreEquivalent(new[] { "bow", "half_left", "half_right" }, System.Array.ConvertAll(parts, p => p.name));
            var bounds = parts[0].bounds;
            foreach (var p in parts) bounds.Encapsulate(p.bounds);
            Assert.AreEqual(0.030f, bounds.size.x, 0.001f);
            Assert.AreEqual(0.0064f, bounds.size.y, 0.001f);
            Assert.AreEqual(0.2345f, bounds.size.z, 0.001f);
            var left = model.transform.Find("half_left").position;
            var right = model.transform.Find("half_right").position;
            Assert.AreEqual(0.026f, Mathf.Abs(left.x - right.x), 0.001f);
            var notice = System.IO.File.ReadAllText("Assets/StreamingAssets/CREDITS.txt");
            StringAssert.Contains("Copyright (c) 2026 Deepankar Biswas", notice);
            StringAssert.Contains("The above copyright notice and this permission notice shall be included", notice);
        }

        static Mesh Generated(string name) => AssetDatabase.LoadAssetAtPath<Mesh>("Assets/Strigal/Art/Generated/" + name + ".asset");

        /// <summary>SHEEP-01: шерсть есть на каждом участке среза, тело спрятано под ней, а морда и ноги от шерсти не зависят.</summary>
        [Test] public void Sheep01_CoatCoversEverySegmentAndHidesTheBody()
        {
            Mesh coat = Generated("Sheep_coat"), skin = Generated("Sheep_skin");
            Assert.AreEqual(1298 * 4 * 3, coat.vertexCount);
            Assert.AreEqual(coat.vertexCount, skin.vertexCount);
            Vector3[] outer = coat.vertices, inner = skin.vertices;
            // координаты правил: полуоси туловища модели растянуты до формы среза
            var trunk = new Vector3(0.218f, 0.306f, 0.577f);
            var area = new float[Strigal.Core.SheepRecord.WoolSegments];
            for (var i = 0; i < outer.Length; i += 3)
            {
                var size = Vector3.Cross(outer[i + 1] - outer[i], outer[i + 2] - outer[i]).magnitude / 2;
                for (var k = i; k < i + 3; k++)
                {
                    var p = outer[k];
                    area[Strigal.World.FleeceView.SegmentAt(new Vector3(p.x / trunk.x * Strigal.Economy.Fleece.Radii.X, p.y / trunk.y * Strigal.Economy.Fleece.Radii.Y, p.z / trunk.z * Strigal.Economy.Fleece.Radii.Z))] += size / 3;
                }
            }
            for (var i = 0; i < area.Length; i++) Assert.Greater(area[i], 0.002f, "segment " + i + " has no wool to cut");
            for (var i = 0; i < outer.Length; i++) Assert.That((outer[i] - inner[i]).magnitude, Is.InRange(0.0002f, 0.046f), "vertex " + i);
            Assert.AreEqual(1.21f, coat.bounds.size.z, 0.01f);
            Assert.AreEqual(0.446f, coat.bounds.size.x, 0.01f);
            foreach (var part in new[] { "head", "leg_front_R", "leg_front_L", "leg_back_R", "leg_back_L" }) Assert.Greater(Generated("Sheep_" + part).vertexCount, 0, part);
            Assert.Greater(Generated("Sheep_head").bounds.max.z, coat.bounds.max.z + 0.1f, "the face looks forward out of the wool");
        }

        /// <summary>MODELS-M11: каждый файл есть, лёгкий и на своём материале, а авторы и лицензии названы в сборке.</summary>
        [Test] public void Models11_AreLightAndCredited()
        {
            foreach (var (file, most) in new[] { ("INTAKE-01", 1700), ("SHOP-01", 9000), ("WOOL-01", 310), ("TREE-birch", 3000), ("TREE-oak", 1700), ("PEN-C-fence", 430), ("PEN-C-gate", 1200), ("GATE-01_leaf", 250), ("GATE-01_posts", 100), ("SIGN-arrow", 120), ("SIGN-post", 90), ("SIGN-plate", 300) })
            {
                var mesh = Generated("Kit_" + file);
                Assert.IsNotNull(mesh, file);
                Assert.That(mesh.triangles.Length / 3, Is.InRange(10, most), file);
            }
            var clips = System.Linq.Enumerable.OfType<AnimationClip>(AssetDatabase.LoadAllAssetsAtPath("Assets/Strigal/Art/M11/DOG-01.fbx"));
            foreach (var name in new[] { "Idle", "Idle_2", "Walk", "Gallop" }) Assert.IsTrue(System.Linq.Enumerable.Any(clips, c => c.name == name && c.legacy && c.length > 0.2f), name);
            var notice = System.IO.File.ReadAllText("Assets/StreamingAssets/CREDITS.txt");
            foreach (var words in new[] { "Open Barn", "General Store", "Shiba Inu", "Quaternius", "Grab3D", "Kenney", "Harvest Hearth", "Dario Barresi", "CC0 1.0" }) StringAssert.Contains(words, notice);
        }

        /// <summary>Вид фермы растёт с планами и не выходит за шесть.</summary>
        [Test] public void FarmLook_StageFollowsPlans()
        {
            for (var plans = 0; plans <= 6; plans++) Assert.AreEqual(Mathf.Min(plans, 5), Strigal.World.FarmLook.StageFor(plans));
        }

        /// <summary>CC BY 4.0: автор, ссылка, лицензия и изменения обязаны быть в файле, который входит в обе сборки.</summary>
        [Test] public void AttributionShipsWithTheGame()
        {
            var notice = System.IO.File.ReadAllText("Assets/StreamingAssets/CREDITS.txt");
            foreach (var words in new[]
            {
                "\"Sheep\"", "DibArts", "https://sketchfab.com/3d-models/sheep-5b11b1aedc9a478eb5e2f3adcf0f4e2e",
                "\"Low-Poly Fence Asset Pack\"", "Andrew Walsh", "https://sketchfab.com/3d-models/low-poly-fence-asset-pack-d242ecdbb1bc418d95058aeb79b69112",
                "http://creativecommons.org/licenses/by/4.0/", "Changes:",
            }) StringAssert.Contains(words, notice);
        }

        /// <summary>TABLE-01: размеры источника, посадка на землю и цвета из model.glb (там они линейные).</summary>
        [Test] public void Table01_KeepsSizeAndColours()
        {
            var model = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Strigal/Art/TABLE-01/TABLE-01.fbx");
            Assert.IsNotNull(model);
            var renderers = model.GetComponentsInChildren<MeshRenderer>();
            Assert.AreEqual(2, renderers.Length);
            var bounds = renderers[0].bounds;
            foreach (var r in renderers)
            {
                bounds.Encapsulate(r.bounds);
                Assert.AreEqual("Universal Render Pipeline/Lit", r.sharedMaterial.shader.name);
                var wood = r.name == "wood";
                var want = wood ? new Color(0.58f, 0.37f, 0.18f) : new Color(0.17f, 0.22f, 0.21f);
                var got = r.sharedMaterial.color.linear;
                for (var i = 0; i < 3; i++) Assert.AreEqual(want[i], got[i], 0.01f, r.name + " colour " + i);
            }
            Assert.AreEqual(1.2f, bounds.size.x, 0.01f);
            Assert.AreEqual(1.23f, bounds.size.y, 0.01f);
            Assert.AreEqual(0.6f, bounds.size.z, 0.01f);
            Assert.AreEqual(0f, bounds.min.y, 0.01f);
        }
    }
}
