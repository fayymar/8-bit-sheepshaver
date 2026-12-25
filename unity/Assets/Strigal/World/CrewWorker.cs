using UnityEngine;

namespace Strigal.World
{
    /// <summary>Вид одного работника. Что делать, решает CrewManager.</summary>
    public sealed class CrewWorker : MonoBehaviour
    {
        public Transform model, armLeft, armRight;
        [Tooltip("Мешок за спиной, виден с грузом")] public GameObject sack;
        float walked;

        public void Pose(float step, bool shearing, bool loaded)
        {
            walked += step;
            sack.SetActive(loaded);
            var swing = step > 0 ? Mathf.Sin(walked * 3.2f) * 35 : 0;
            if (shearing) swing = 0;
            armLeft.localRotation = Quaternion.Euler(shearing ? -60 : swing, 0, 0);
            armRight.localRotation = Quaternion.Euler(shearing ? -62 + Mathf.Sin(Time.time * 9) * 14 : -swing, 0, 0);
            model.localPosition = Vector3.up * (step > 0 ? Mathf.Abs(Mathf.Sin(walked * 3.2f)) * 0.04f : 0);
        }
    }
}
