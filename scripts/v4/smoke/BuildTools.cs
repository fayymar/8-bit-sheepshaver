using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

public static class BuildTools
{
    const string ScenePath = "Assets/Scenes/Smoke.unity";

    public static void Setup()
    {
        Directory.CreateDirectory("Assets/Scenes"); Directory.CreateDirectory("Assets/Settings");
        var rd = ScriptableObject.CreateInstance<UniversalRendererData>();
        AssetDatabase.CreateAsset(rd, "Assets/Settings/Renderer.asset");
        var asset = UniversalRenderPipelineAsset.Create(rd);
        AssetDatabase.CreateAsset(asset, "Assets/Settings/URP.asset");
        GraphicsSettings.defaultRenderPipeline = asset;
        QualitySettings.renderPipeline = asset;

        var sc = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var cam = new GameObject("Main Camera", typeof(Camera)); cam.tag = "MainCamera";
        cam.transform.position = new Vector3(0, 1.2f, -3); cam.transform.LookAt(new Vector3(0, 0.5f, 0));
        var lg = new GameObject("Sun"); var l = lg.AddComponent<Light>(); l.type = LightType.Directional; lg.transform.rotation = Quaternion.Euler(50, -30, 0);
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane); ground.name = "Ground";
        var mat = new Material(Shader.Find("Universal Render Pipeline/Lit")); mat.color = new Color(0.45f, 0.65f, 0.35f);
        AssetDatabase.CreateAsset(mat, "Assets/Settings/Grass.mat"); ground.GetComponent<Renderer>().sharedMaterial = mat;
        var model = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/SheepTest.fbx");
        GameObject inst;
        if (model != null) { inst = (GameObject)PrefabUtility.InstantiatePrefab(model); Debug.Log("FBX_IMPORT_OK " + model.name + " meshes=" + model.GetComponentsInChildren<MeshFilter>().Length); }
        else { inst = GameObject.CreatePrimitive(PrimitiveType.Sphere); Debug.LogError("FBX_IMPORT_MISSING"); }
        inst.AddComponent<SmokeRuntime>();
        EditorSceneManager.SaveScene(sc, ScenePath);
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
        PlayerSettings.productName = "StrigalSmoke"; PlayerSettings.companyName = "Strigal";
        AssetDatabase.SaveAssets();
        Debug.Log("SETUP_OK pipeline=" + GraphicsSettings.currentRenderPipeline.GetType().Name);
    }

    static void Build(BuildTarget target, BuildTargetGroup group, string path)
    {
        var opt = new BuildPlayerOptions { scenes = new[] { ScenePath }, locationPathName = path, target = target, options = BuildOptions.None };
        var rep = BuildPipeline.BuildPlayer(opt);
        Debug.Log("BUILD_RESULT " + target + " " + rep.summary.result + " size=" + rep.summary.totalSize + " errors=" + rep.summary.totalErrors + " time=" + rep.summary.totalTime);
        if (rep.summary.result != BuildResult.Succeeded) EditorApplication.Exit(1);
    }
    public static void BuildWindows() { Build(BuildTarget.StandaloneWindows64, BuildTargetGroup.Standalone, "../builds/win/StrigalSmoke.exe"); }
    public static void BuildWeb()
    {
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
        PlayerSettings.WebGL.decompressionFallback = false;
        Build(BuildTarget.WebGL, BuildTargetGroup.WebGL, "../builds/web");
    }
}
