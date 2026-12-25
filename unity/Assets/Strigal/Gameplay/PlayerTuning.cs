using UnityEngine;

namespace Strigal.Gameplay
{
    [CreateAssetMenu(menuName = "Strigal/Player Tuning")]
    public sealed class PlayerTuning : ScriptableObject
    {
        [Tooltip("м/с")] public float walkSpeed = 3.6f;
        [Tooltip("м/с²")] public float acceleration = 30f;
        [Tooltip("м/с²")] public float gravity = 20f;
        [Tooltip("градусов на пиксель при чувствительности 1")] public float degreesPerPixel = 0.1f;
        [Tooltip("градусов")] public float maxPitch = 85f;
        [Tooltip("м")] public float reach = 2.4f;
    }
}
