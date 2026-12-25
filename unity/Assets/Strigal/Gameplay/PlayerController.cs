using UnityEngine;

namespace Strigal.Gameplay
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class PlayerController : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public PlayerTuning tuning;
        public Transform head;

        public CharacterController Body { get; private set; }
        public float Yaw { get; private set; }
        public float Pitch { get; private set; }
        Vector3 horizontal;
        float vertical;
        int ignoreLookFrames;

        void Awake()
        {
            Body = GetComponent<CharacterController>();
            Yaw = transform.eulerAngles.y;
            session.Changed += OnSessionChanged;
        }
        void OnDestroy() => session.Changed -= OnSessionChanged;

        void OnSessionChanged()
        {
            horizontal = Vector3.zero;
            ignoreLookFrames = 2; // при захвате курсора приходит скачок дельты
        }

        /// <summary>Мгновенный перенос: точка появления и съёмка видов.</summary>
        public void Teleport(Vector3 position, float yaw, float pitch)
        {
            Body.enabled = false;
            transform.position = position;
            Body.enabled = true;
            vertical = 0;
            Yaw = yaw;
            Pitch = pitch;
            ApplyLook();
        }

        void Update()
        {
            if (session.State != PlayState.Playing) return;
            if (ignoreLookFrames > 0) ignoreLookFrames--;
            else
            {
                var look = session.Look.ReadValue<Vector2>() * (tuning.degreesPerPixel * root.Sensitivity);
                Yaw = Mathf.Repeat(Yaw + look.x, 360f);
                Pitch = Mathf.Clamp(Pitch - look.y, -tuning.maxPitch, tuning.maxPitch);
                ApplyLook();
            }

            var dt = Mathf.Min(Time.deltaTime, 0.05f);
            var move = Vector2.ClampMagnitude(session.Move.ReadValue<Vector2>(), 1f);
            var target = transform.rotation * new Vector3(move.x, 0, move.y) * tuning.walkSpeed * (1 + root.Farm.WalkBonusPercent / 100f);
            horizontal = Vector3.MoveTowards(horizontal, target, tuning.acceleration * dt);
            vertical = Body.isGrounded ? -2f : vertical - tuning.gravity * dt;
            Body.Move((horizontal + Vector3.up * vertical) * dt);
        }

        void ApplyLook()
        {
            transform.rotation = Quaternion.Euler(0, Yaw, 0);
            head.localRotation = Quaternion.Euler(Pitch, 0, 0);
        }
    }
}
