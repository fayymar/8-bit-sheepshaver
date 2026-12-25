using UnityEngine;

namespace Strigal.Gameplay
{
    /// <summary>Точка, с которой взаимодействуют по E. Строки берутся по stationId.</summary>
    public class Station : MonoBehaviour
    {
        public string stationId;
        protected string Key(string suffix) => "station." + stationId + "." + suffix;
        public string NameKey => Key("name");
        public virtual string PromptKey => Key("prompt");
        /// <summary>Подстановки в подсказку. Массу передавать как Grams: её вид зависит от языка.</summary>
        public virtual object[] PromptArgs => null;
        /// <summary>Подсказка описывает действие по E; иначе показывается как есть.</summary>
        public virtual bool PromptIsAction => true;
        /// <summary>Подстановки в сообщение последнего Use.</summary>
        public object[] MessageArgs { get; protected set; }
        /// <returns>Ключ сообщения игроку.</returns>
        public virtual string Use(PlayerController player) => Key("used");
    }
}
