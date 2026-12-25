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
        public static long Percent(long value, long goal) => value >= goal ? 100 : value * 100 / goal;
    }
}
