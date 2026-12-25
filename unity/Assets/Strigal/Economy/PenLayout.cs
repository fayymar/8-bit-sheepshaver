using System;
using System.Collections.Generic;
using System.Linq;

namespace Strigal.Economy
{
    /// <summary>
    /// Размеры загона по вместимости и постоянные места овец. Восточная сторона с калиткой не двигается,
    /// загон растёт на запад, север и юг. Вдоль прохода от калитки мест нет, поэтому до овец всегда можно дойти.
    /// Первый ряд стоит за открытой створкой калитки, иначе она закрывала бы овцу от игрока.
    /// Овца с номером N стоит на месте N при любом размере загона: расширение никого не переставляет.
    /// </summary>
    public static class PenLayout
    {
        public const float GateX = -5, AisleZ = 4, AisleHalf = 1.1f;
        const float FirstColumn = 2.2f, ColumnStep = 1.3f, FirstRow = 1.6f, RowStep = 1.25f, Margin = 0.7f;

        public readonly struct Size
        {
            public readonly int Capacity;
            /// <summary>Глубина от калитки на запад и полуширина от прохода, метры.</summary>
            public readonly float Width, Half;
            public Size(int capacity, float width, float half) { Capacity = capacity; Width = width; Half = half; }
            public float West => GateX - Width;
        }

        public static readonly Size[] Sizes =
        {
            new Size(10, 9, 3), new Size(20, 9, 3.7f), new Size(40, 11, 4.9f), new Size(70, 13.4f, 6.2f),
            new Size(110, 16, 7.4f), new Size(170, 21.2f, 8.7f), new Size(250, 22.5f, 11.2f),
        };

        /// <summary>Наименьший загон, в котором хватает мест.</summary>
        public static int IndexFor(long capacity)
        {
            for (var i = 0; i < Sizes.Length; i++) if (Sizes[i].Capacity >= capacity) return i;
            return Sizes.Length - 1;
        }

        public static readonly IReadOnlyList<(float X, float Z)> Places = Build();

        static List<(float, float)> Build()
        {
            var result = new List<(float X, float Z)>();
            foreach (var size in Sizes)
            {
                var free = new List<(int Column, float X, float Z)>();
                for (var c = 0; FirstColumn + c * ColumnStep <= size.Width - Margin + 0.001f; c++)
                    for (var r = 0; FirstRow + r * RowStep <= size.Half - Margin + 0.001f; r++)
                        foreach (var side in new[] { -1, 1 })
                        {
                            var p = (X: GateX - FirstColumn - c * ColumnStep, Z: AisleZ + side * (FirstRow + r * RowStep));
                            if (!result.Contains(p)) free.Add((c, p.X, p.Z));
                        }
                // первые овцы стоят вразброс, остальные заполняют загон от калитки
                var order = result.Count == 0
                    ? free.OrderBy(p => (p.Column * 3 + (p.Z > AisleZ ? 1 : 0)) % 5).ThenByDescending(p => p.X)
                    : free.OrderByDescending(p => p.X).ThenBy(p => Math.Abs(p.Z - AisleZ));
                result.AddRange(order.Take(size.Capacity - result.Count).Select(p => (p.X, p.Z)));
                if (result.Count != size.Capacity) throw new InvalidOperationException("pen " + size.Capacity + " has only " + result.Count + " places");
            }
            return result;
        }
    }
}
