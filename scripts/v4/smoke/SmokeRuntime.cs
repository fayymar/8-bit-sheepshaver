using UnityEngine;
public class SmokeRuntime : MonoBehaviour
{
    int frames;
    string shot;
    void Start()
    {
        var args = System.Environment.GetCommandLineArgs();
        var i = System.Array.IndexOf(args, "-smokeShot");
        if (i >= 0 && i + 1 < args.Length) shot = args[i + 1];
        var rp = UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
        Debug.Log("SMOKE_START unity=" + Application.unityVersion + " pipeline=" + (rp != null ? rp.GetType().Name : "builtin") + " platform=" + Application.platform + " gpu=" + SystemInfo.graphicsDeviceName + " api=" + SystemInfo.graphicsDeviceType);
    }
    void Update()
    {
        transform.Rotate(0, 45 * Time.deltaTime, 0);
        frames++;
        if (frames == 60 && shot != null) ScreenCapture.CaptureScreenshot(shot);
        if (frames == 120) { Debug.Log("SMOKE_OK frames=" + frames); if (Application.platform == RuntimePlatform.WindowsPlayer) Application.Quit(0); }
    }
}
