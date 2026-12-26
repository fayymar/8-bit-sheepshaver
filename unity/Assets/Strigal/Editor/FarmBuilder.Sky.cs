using System.IO;
using Strigal.Gameplay;
using Strigal.World;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace Strigal.EditorTools
{
    /// <summary>M14: небо с облаками, музыка и звук. Картинка неба рисуется здесь же, чужих материалов нет.</summary>
    public static partial class FarmBuilder
    {
        const string MusicFile = "Assets/Strigal/Audio/Meadow.wav";

        static void Sky()
        {
            var go = new GameObject("Sky", typeof(MeshFilter), typeof(MeshRenderer));
            var dome = go.AddComponent<SkyDome>();
            dome.dome = go.GetComponent<MeshRenderer>();
            dome.drawnFor = RenderSettings.fogColor;
            go.GetComponent<MeshFilter>().sharedMesh = Save(DomeMesh(), "Sky.asset");
            var path = Generated + "Sky.mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) AssetDatabase.CreateAsset(m = new Material(Shader.Find("Universal Render Pipeline/Unlit")), path);
            m.SetTexture("_BaseMap", SkyPicture());
            m.SetFloat("_Cull", (float)CullMode.Off);
            m.SetFloat("_ZWrite", 0);
            m.renderQueue = (int)RenderQueue.Background;
            dome.dome.sharedMaterial = m;
            dome.dome.shadowCastingMode = ShadowCastingMode.Off;
            dome.dome.receiveShadows = false;
        }

        /// <summary>Купол радиусом 20 м: ближе начала дымки, глубину не пишет, поэтому рисуется позади всего.</summary>
        static Mesh DomeMesh()
        {
            const int around = 32, up = 10;
            const float low = -12, high = 90, radius = 20;
            var v = new Vector3[(around + 1) * (up + 1)];
            var uv = new Vector2[v.Length];
            var t = new int[around * up * 6];
            for (var j = 0; j <= up; j++)
                for (var i = 0; i <= around; i++)
                {
                    var k = j * (around + 1) + i;
                    float a = i * 2 * Mathf.PI / around, e = Mathf.Lerp(low, high, j / (float)up) * Mathf.Deg2Rad;
                    v[k] = new Vector3(Mathf.Cos(a) * Mathf.Cos(e), Mathf.Sin(e), Mathf.Sin(a) * Mathf.Cos(e)) * radius;
                    uv[k] = new Vector2(i / (float)around, j / (float)up);
                    if (i == around || j == up) continue;
                    var q = (j * around + i) * 6;
                    t[q] = k; t[q + 1] = t[q + 3] = k + around + 1; t[q + 2] = t[q + 5] = k + 1; t[q + 4] = k + around + 2;
                }
            var mesh = new Mesh { name = "Sky", vertices = v, uv = uv, triangles = t };
            mesh.RecalculateBounds();
            return mesh;
        }

        static Texture2D SkyPicture()
        {
            const int w = 2048, h = 512;
            const string path = Generated + "Sky.png";
            var pixels = new Color[w * h];
            Color horizon = RenderSettings.fogColor, zenith = new Color32(0x6F, 0xAE, 0xD6, 255);
            for (var y = 0; y < h; y++)
            {
                var e = Mathf.Lerp(-12, 90, y / (h - 1f));
                var c = Color.Lerp(horizon, zenith, Mathf.SmoothStep(0, 1, Mathf.Clamp01((e - 2) / 60)));
                for (var x = 0; x < w; x++) pixels[y * w + x] = c;
            }
            // облака из кругов с плоским низом, как у остальной низкополигональной картинки
            var r = new System.Random(14);
            float R(float a, float b) => a + (float)r.NextDouble() * (b - a);
            for (var n = 0; n < 15; n++)
            {
                float cx = (n + R(0.1f, 0.9f)) * w / 15, elevation = R(14, 38), size = R(26, 52);
                var baseY = (elevation + 12) / 102 * h;
                // к зениту круги на куполе сжимаются по ширине: растянуть обратно
                var stretch = 1 / Mathf.Cos(elevation * Mathf.Deg2Rad) * (w / 360f) / (h / 102f);
                var puffs = 4 + r.Next(3);
                for (var p = 0; p < puffs; p++)
                {
                    var side = (p + 0.5f) / puffs * 2 - 1;
                    float rad = size * (1 - 0.6f * side * side) * R(0.75f, 1), px = cx + side * size * 1.9f * stretch;
                    for (var y = Mathf.FloorToInt(baseY - 2); y < Mathf.Min(h, baseY + rad); y++)
                        for (var x = Mathf.FloorToInt(px - rad * stretch); x <= px + rad * stretch; x++)
                        {
                            var d = Mathf.Sqrt((x - px) * (x - px) / (stretch * stretch) + (y - baseY) * (y - baseY));
                            var k = Mathf.Clamp01((rad - d) / 3) * Mathf.Clamp01((y - baseY + 2) / 3);
                            if (k <= 0) continue;
                            ref var c = ref pixels[y * w + (x % w + w) % w];
                            var lit = Color.Lerp(new Color32(0xE3, 0xE6, 0xE2, 255), new Color32(0xFF, 0xFC, 0xF2, 255), Mathf.Clamp01((y - baseY) / size * 1.6f));
                            c = Color.Lerp(c, lit, k * 0.92f);
                        }
                }
            }
            var picture = new Texture2D(w, h, TextureFormat.RGB24, false);
            picture.SetPixels(pixels);
            File.WriteAllBytes(path, picture.EncodeToPNG());
            Object.DestroyImmediate(picture);
            AssetDatabase.ImportAsset(path);
            var import = (TextureImporter)AssetImporter.GetAtPath(path);
            import.wrapModeU = TextureWrapMode.Repeat; import.wrapModeV = TextureWrapMode.Clamp;
            import.mipmapEnabled = false; import.maxTextureSize = 2048; import.textureCompression = TextureImporterCompression.CompressedHQ;
            import.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }

        static void Sounds(PlaySession session, PlayerController player)
        {
            var import = (AudioImporter)AssetImporter.GetAtPath(MusicFile);
            var s = import.defaultSampleSettings;
            s.loadType = AudioClipLoadType.CompressedInMemory; s.compressionFormat = AudioCompressionFormat.Vorbis; s.quality = 0.5f;
            import.defaultSampleSettings = s;
            import.loadInBackground = true;
            import.SaveAndReimport();
            var a = root.gameObject.AddComponent<FarmAudio>();
            a.root = root; a.herd = herd; a.session = session; a.player = player;
            a.music = AssetDatabase.LoadAssetAtPath<AudioClip>(MusicFile);
        }
    }
}
