using System;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace Strigal.EditorTools
{
    /// <summary>Точки входа для -executeMethod. Папка сборки — в STRIGAL_BUILD_DIR.</summary>
    public static class BuildCommands
    {
        public static void BuildWindows() => Build(BuildTarget.StandaloneWindows64, "/win/Strigal.exe");
        public static void BuildWeb() => Build(BuildTarget.WebGL, "/web");

        static void Build(BuildTarget target, string path)
        {
            var dir = Environment.GetEnvironmentVariable("STRIGAL_BUILD_DIR");
            if (string.IsNullOrEmpty(dir)) throw new Exception("STRIGAL_BUILD_DIR is not set");
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { FarmBuilder.ScenePath }, locationPathName = dir + path, target = target, options = BuildOptions.StrictMode,
            });
            var s = report.summary;
            Debug.Log("BUILD_RESULT " + target + " " + s.result + " size=" + s.totalSize + " errors=" + s.totalErrors + " warnings=" + s.totalWarnings + " time=" + s.totalTime);
            if (s.result != BuildResult.Succeeded) EditorApplication.Exit(1);
        }
    }
}
