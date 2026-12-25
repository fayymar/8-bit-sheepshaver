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
