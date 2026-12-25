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
        /// <returns>Ключ сообщения игроку.</returns>
        public virtual string Use(PlayerController player) => Key("used");
    }
}
