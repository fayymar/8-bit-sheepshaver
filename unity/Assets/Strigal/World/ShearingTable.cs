using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Поворотный стол: принимает овцу с поводка и крутится вместе с ней.</summary>
    public sealed class ShearingTable : Station, ISheepPlace
    {
        const float StepDegrees = 30f, HeldDegreesPerSecond = 110f, SpinDegreesPerSecond = 240f;

        public GameRoot root;
        [Tooltip("Вращается: модель стола и место овцы")] public Transform turntable;
        public Transform seat;
        [Tooltip("Где останавливается тот, кто привёл овцу")] public Vector3 standing;
        [Tooltip("Дорога овцы в загон, дальше по проходу на своё место")] public Vector3[] wayOut;
        public Transform Seat => seat;
        public Vector3[] WayOut => wayOut;
        bool Gold => stationId == StationIds.GoldTable;
        SheepRecord Here => root.Farm.On(stationId);
        [Tooltip("Лампа над столом: загорается после покупки")] public GameObject lamp;
        float target, angle;

        /// <summary>Учебная подсказка исчезает, как только игрок начал стричь.</summary>
        public override string PromptKey => Here is SheepRecord s
            ? Farm.ShornPermille(s) < 50 ? Key("shear") : null
            : Key(root.Farm.Led != null ? "place" : "prompt");
        public override bool PromptIsAction => Here == null;

        public override string Use(PlayerController player)
        {
            var led = root.Farm.Led;
            if (Here != null) return Key(led != null ? "occupied" : "hint");
            if (led == null) return Key("used");
            if (led.Golden != Gold) return Gold ? "gold.only_gold" : "gold.other_table";
            if (!root.Farm.TryPlace(stationId)) return Key("wait");
            root.Save();
            return Key("placed");
        }

        void Update() { var on = root.Farm.Shop.Value(UpgradeIds.TableLight) > 0; if (lamp.activeSelf != on) lamp.SetActive(on); }

        /// <param name="notches">Щелчки колеса: знак — направление.</param>
        /// <param name="held">Удержание Z/X: −1…1.</param>
        public void Turn(int notches, float held, float dt)
        {
            var fast = 1 + root.Farm.Shop.Value(UpgradeIds.TableTurn) / 100f;
            // не копить поворот от быстрого тачпада
            if (Mathf.Abs(target + notches * StepDegrees - angle) <= StepDegrees * 3) target += notches * StepDegrees;
            if (held != 0) target = angle + held * HeldDegreesPerSecond * fast * dt;
            angle = Mathf.MoveTowards(angle, target, SpinDegreesPerSecond * fast * dt);
            turntable.localRotation = Quaternion.Euler(0, angle, 0);
        }
    }
}
