using UnityEngine;
public class SmokeRuntime : MonoBehaviour
{
    int frames;
    void Start() { Debug.Log("SMOKE_START pipeline=" + (UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline != null ? UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline.GetType().Name : "builtin") + " platform=" + Application.platform); }
    void Update() { transform.Rotate(0, 45 * Time.deltaTime, 0); if (++frames == 120) { Debug.Log("SMOKE_OK frames=" + frames); if (Application.platform == RuntimePlatform.WindowsPlayer) Application.Quit(0); } }
}
