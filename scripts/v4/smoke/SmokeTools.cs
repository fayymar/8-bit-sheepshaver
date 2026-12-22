using System;
using System.IO;
using System.Threading;
using UnityEditor;
using UnityEditor.PackageManager;
using UnityEditor.PackageManager.Requests;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

public static class SmokeTools
{
    public static void AddUrp()
    {
        AddRequest r = Client.Add("com.unity.render-pipelines.universal");
        var t0 = DateTime.UtcNow;
        while (!r.IsCompleted)
        {
            Thread.Sleep(200);
            if ((DateTime.UtcNow - t0).TotalSeconds > 600) { Debug.LogError("URP add timeout"); EditorApplication.Exit(2); return; }
        }
        if (r.Status == StatusCode.Success) Debug.Log("URP_ADDED " + r.Result.packageId);
        else { Debug.LogError("URP_FAIL " + r.Error.message); EditorApplication.Exit(1); }
    }
}
