using System;
using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Strigal.World
{
    /// <summary>Вывеска с названием станции на текущем языке.</summary>
    public sealed class LocalizedLabel : MonoBehaviour
    {
        public GameRoot root;
        public string key;
        public Text label;
        IDisposable subscription;

        void Start() { subscription = root.Bus.Subscribe<LanguageChanged>(_ => Refresh()); Refresh(); }
        void OnDestroy() => subscription?.Dispose();
        void Refresh() => label.text = root.Text[key];
    }
}
