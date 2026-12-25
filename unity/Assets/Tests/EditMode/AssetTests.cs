using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace Strigal.Tests.EditMode
{
    public class AssetTests
    {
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
