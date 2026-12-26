using UnityEngine;
using UnityEngine.Rendering;

namespace Strigal.World
{
    /// <summary>Небо: купол вокруг той камеры, которая сейчас рисует. У горизонта его цвет равен цвету дымки, поэтому край земли не виден.</summary>
    public sealed class SkyDome : MonoBehaviour
    {
        const float TurnPerSecond = 0.12f;
        [Tooltip("Цвет дымки, под который нарисована картинка неба")] public Color drawnFor = Color.white;
        public MeshRenderer dome;
        MaterialPropertyBlock block;
        float turn;

        void OnEnable() { block = new MaterialPropertyBlock(); RenderPipelineManager.beginCameraRendering += Follow; }
        void OnDisable() => RenderPipelineManager.beginCameraRendering -= Follow;
        void Update() => turn = Mathf.Repeat(turn + TurnPerSecond * Time.unscaledDeltaTime, 360);

        void Follow(ScriptableRenderContext _, Camera eye)
        {
            transform.SetPositionAndRotation(eye.transform.position, Quaternion.Euler(0, turn, 0));
            var f = RenderSettings.fogColor;
            block.SetColor("_BaseColor", new Color(f.r / drawnFor.r, f.g / drawnFor.g, f.b / drawnFor.b));
            dome.SetPropertyBlock(block);
        }
    }
}
