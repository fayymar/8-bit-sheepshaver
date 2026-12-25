namespace Strigal.Core
{
    /// <summary>Масса как подстановка в строку: форматируется по языку в момент показа.</summary>
    public readonly struct Grams
    {
        public readonly long Value;
        public Grams(long value) { Value = value; }
    }

    /// <summary>Строка таблицы как подстановка в другую строку.</summary>
    public readonly struct TextKey
    {
        public readonly string Value;
        public TextKey(string value) { Value = value; }
    }

    /// <summary>Числа для экрана. Масса усекается, а не округляется: «100 кг» не появится раньше времени.</summary>
    public static class Units
    {
        public static string Kg(long grams, string language) =>
            grams / 1000 + (language == "ru" ? "," : ".") + (grams % 1000 / 10).ToString("00");
        /// <summary>«0,14 / 2 т»: зачтённая масса усекается, единица выбирается по порогу.</summary>
        public static string Progress(long grams, long goal, string language)
        {
            var tonnes = goal >= 1_000_000;
            return Amount(grams, tonnes, 2, language) + " / " + Amount(goal, tonnes, 0, language) + " " + (language == "ru" ? tonnes ? "т" : "кг" : tonnes ? "t" : "kg");
        }

        static string Amount(long grams, bool tonnes, int digits, string language)
        {
            long unit = tonnes ? 1_000_000 : 1000, whole = grams / unit;
            var text = whole.ToString("#,0", System.Globalization.CultureInfo.InvariantCulture).Replace(',', '\u00A0');
            return digits == 0 ? text : text + (language == "ru" ? "," : ".") + (grams % unit * 100 / unit).ToString("00");
        }

        public static long Percent(long value, long goal) => value >= goal ? 100 : value * 100 / goal;
    }
}
