using System.Collections.Generic;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Дорога для собаки и работников: в загон только через калитку и по проходу, во дворе напрямую,
    /// а если мешает постройка — через опорные точки. Физика сцены только проверяет, свободен ли отрезок.
    /// </summary>
    public sealed class Routes : MonoBehaviour
    {
        const float Radius = 0.28f, GateIn = PenLayout.GateX - 1.3f, GateOut = PenLayout.GateX + 1.6f;
        /// <summary>Игрок и собака на слое Ignore Raycast дорогу не закрывают.</summary>
        const int Mask = ~(1 << 2);

        public Herd herd;
        public Vector3[] nodes;
        bool[,] links;

        /// <summary>На дворе появилась или исчезла постройка.</summary>
        public void Changed() => links = null;

        public List<Vector3> Find(Vector3 from, Vector3 to)
        {
            from.y = to.y = 0;
            var path = new List<Vector3>();
            bool a = Inside(from), b = Inside(to);
            if (a && b) { Aisle(path, from.x); Aisle(path, to.x); path.Add(to); return path; }
            if (a) { Aisle(path, from.x); Aisle(path, GateIn); from = new Vector3(GateOut, 0, PenLayout.AisleZ); path.Add(from); }
            Yard(path, from, b ? new Vector3(GateOut, 0, PenLayout.AisleZ) : to);
            if (b) { Aisle(path, GateIn); Aisle(path, to.x); path.Add(to); }
            return path;
        }

        bool Inside(Vector3 p) => p.x < PenLayout.GateX && herd.InPen(p);
        static void Aisle(List<Vector3> path, float x) => path.Add(new Vector3(Mathf.Min(x, GateIn), 0, PenLayout.AisleZ));

        static bool Clear(Vector3 a, Vector3 b)
        {
            var d = b - a;
            return d.sqrMagnitude < 0.01f || !Physics.SphereCast(a + Vector3.up * 0.5f, Radius, d.normalized, out _, d.magnitude, Mask, QueryTriggerInteraction.Ignore);
        }

        void Yard(List<Vector3> path, Vector3 from, Vector3 to)
        {
            if (Clear(from, to)) { path.Add(to); return; }
            var n = nodes.Length;
            if (links == null)
            {
                links = new bool[n, n];
                for (var i = 0; i < n; i++) for (var j = 0; j < i; j++) links[i, j] = links[j, i] = Clear(nodes[i], nodes[j]);
            }
            var cost = new float[n];
            var previous = new int[n];
            var done = new bool[n];
            for (var i = 0; i < n; i++) { previous[i] = -1; cost[i] = Clear(from, nodes[i]) ? Vector3.Distance(from, nodes[i]) : float.PositiveInfinity; }
            int best = -1;
            var bestCost = float.PositiveInfinity;
            for (var round = 0; round < n; round++)
            {
                var k = -1;
                for (var i = 0; i < n; i++) if (!done[i] && cost[i] < float.PositiveInfinity && (k < 0 || cost[i] < cost[k])) k = i;
                if (k < 0 || cost[k] >= bestCost) break;
                done[k] = true;
                if (Clear(nodes[k], to) && cost[k] + Vector3.Distance(nodes[k], to) < bestCost) { best = k; bestCost = cost[k] + Vector3.Distance(nodes[k], to); }
                for (var i = 0; i < n; i++)
                    if (links[k, i] && cost[k] + Vector3.Distance(nodes[k], nodes[i]) < cost[i]) { cost[i] = cost[k] + Vector3.Distance(nodes[k], nodes[i]); previous[i] = k; }
            }
            var at = path.Count;
            for (var i = best; i >= 0; i = previous[i]) path.Insert(at, nodes[i]);
            path.Add(to);
        }
    }
}
