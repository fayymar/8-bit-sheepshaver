using UnityEngine;
using UnityEngine.Rendering;
public class SmokeRuntime : MonoBehaviour
{
    int frames;
    bool ok;
    string shot;
    void Start()
    {
        var args = System.Environment.GetCommandLineArgs();
        var i = System.Array.IndexOf(args, "-smokeShot");
        if (i >= 0 && i + 1 < args.Length) shot = args[i + 1];
        int verts = 0;
        foreach (var f in GetComponentsInChildren<MeshFilter>()) if (f.sharedMesh != null) verts += f.sharedMesh.vertexCount;
        var rp = GraphicsSettings.currentRenderPipeline;
        var pipeline = rp != null ? rp.GetType().Name : "builtin";
        ok = verts > 0 && pipeline == "UniversalRenderPipelineAsset";
        Debug.Log("SMOKE_START unity=" + Application.unityVersion + " platform=" + Application.platform + " pipeline=" + pipeline + " verts=" + verts + " api=" + SystemInfo.graphicsDeviceType + " gpu=" + SystemInfo.graphicsDeviceName);
        if (!ok) Debug.LogError("SMOKE_FAIL verts=" + verts + " pipeline=" + pipeline);
    }
    void Update()
    {
        transform.Rotate(0, 45 * Time.deltaTime, 0);
        frames++;
        if (frames == 60 && shot != null) ScreenCapture.CaptureScreenshot(shot);
        if (frames != 120) return;
        if (ok) Debug.Log("SMOKE_OK frames=" + frames);
        if (Application.platform == RuntimePlatform.WindowsPlayer) Application.Quit(ok ? 0 : 1);
    }
}
