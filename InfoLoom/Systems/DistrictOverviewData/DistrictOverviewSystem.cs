using Game;
using Game.Agents;
using Game.Areas;
using Game.Buildings;
using Game.Citizens;
using Game.Common;
using Game.Prefabs;
using Game.Tools;
using Unity.Burst;
using Unity.Collections;
using Unity.Entities;
using Student = Game.Citizens.Student;

namespace InfoLoomTwo.Systems.DistrictOverviewData
{
    /// <summary>
    /// One row of figures per district plus a city-wide row 0, for the District overview panel.
    /// Read-only: runs only while the panel is open. District order is supplied by the UI system so the
    /// rows line up with the district names it sends alongside.
    /// </summary>
    public partial class DistrictOverviewSystem : GameSystemBase
    {
        // Layout of one row, mirrored by UI/src/mods/domain/districtOverview.ts.
        public const int Stride = 16;
        public const int Residents = 0;
        public const int HappinessSum = 1;        // sum of Citizen.Happiness (0-100 each), same basis as vanilla's average
        public const int LowLeisure = 2;          // residents inside the leisure "would seek" zone
        public const int AgeChild = 3;            // 3..6: child, teen, adult, elderly
        public const int Education = 7;           // 7..11: uneducated .. highly educated
        public const int Working = 12;
        public const int Studying = 13;
        public const int OtherActivity = 14;

        [BurstCompile]
        private partial struct DistrictJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<Household> m_Households;
            [ReadOnly] public ComponentLookup<PropertyRenter> m_PropertyRenters;
            [ReadOnly] public ComponentLookup<CurrentDistrict> m_CurrentDistricts;
            [ReadOnly] public ComponentLookup<MovingAway> m_MovingAways;
            [ReadOnly] public ComponentLookup<HealthProblem> m_HealthProblems;
            [ReadOnly] public ComponentLookup<Worker> m_Workers;
            [ReadOnly] public ComponentLookup<Student> m_Students;
            [ReadOnly] public NativeParallelHashMap<Entity, int> m_RowByDistrict;

            public LeisureConfigData m_LeisureConfig;
            public bool m_HasLeisureConfig;
            public NativeArray<int> m_Results;

            private void Execute(Entity entity, in Citizen citizen, in HouseholdMember member)
            {
                Entity household = member.m_Household;

                if (!m_Households.TryGetComponent(household, out Household householdData) ||
                    (householdData.m_Flags & HouseholdFlags.MovedIn) == 0)
                    return;
                if ((citizen.m_State & (CitizenFlags.Tourist | CitizenFlags.Commuter)) != 0)
                    return;
                if (m_MovingAways.HasComponent(household))
                    return;
                if (m_HealthProblems.TryGetComponent(entity, out HealthProblem healthProblem) &&
                    CitizenUtils.IsDead(healthProblem))
                    return;

                Add(0, entity, citizen);

                if (m_PropertyRenters.TryGetComponent(household, out PropertyRenter renter) &&
                    renter.m_Property != Entity.Null &&
                    m_CurrentDistricts.TryGetComponent(renter.m_Property, out CurrentDistrict district) &&
                    m_RowByDistrict.TryGetValue(district.m_District, out int row))
                {
                    Add(row, entity, citizen);
                }
            }

            private void Add(int row, Entity entity, in Citizen citizen)
            {
                int o = row * Stride;
                m_Results[o + Residents]++;
                m_Results[o + HappinessSum] += citizen.Happiness;
                m_Results[o + AgeChild + (int)citizen.GetAge()]++;
                m_Results[o + Education + citizen.GetEducationLevel()]++;

                if (m_HasLeisureConfig &&
                    citizen.GetLeisureCounter() <= m_LeisureConfig.m_LeisureCounterSeekThreshold &&
                    citizen.GetLeisureWellbeing() < m_LeisureConfig.m_LeisureWellbeingThreshold)
                    m_Results[o + LowLeisure]++;

                if (m_Workers.HasComponent(entity))
                    m_Results[o + Working]++;
                else if (m_Students.HasComponent(entity))
                    m_Results[o + Studying]++;
                else
                    m_Results[o + OtherActivity]++;
            }
        }

        private EntityQuery m_CitizenQuery;
        private EntityQuery m_ConfigQuery;
        private Entity[] m_Districts = new Entity[0];

        public NativeArray<int> m_Results;
        public bool IsPanelVisible { get; set; }

        protected override void OnCreate()
        {
            base.OnCreate();
            m_Results = new NativeArray<int>(Stride, Allocator.Persistent);
            m_CitizenQuery = SystemAPI.QueryBuilder()
                .WithAll<Citizen, HouseholdMember>()
                .WithNone<Deleted, Temp>()
                .Build();
            m_ConfigQuery = SystemAPI.QueryBuilder().WithAll<LeisureConfigData>().Build();
        }

        protected override void OnDestroy()
        {
            if (m_Results.IsCreated)
                m_Results.Dispose();
            base.OnDestroy();
        }

        public override int GetUpdateInterval(SystemUpdatePhase phase)
        {
            return 512;
        }

        protected override void OnUpdate()
        {
            if (!IsPanelVisible)
                return;
            Recalculate();
        }

        /// <summary>Districts to report, in display order. Row 0 is always the whole city.</summary>
        public void SetDistricts(Entity[] districts)
        {
            m_Districts = districts;
        }

        public void Recalculate()
        {
            int rows = m_Districts.Length + 1;
            if (m_Results.Length != rows * Stride)
            {
                m_Results.Dispose();
                m_Results = new NativeArray<int>(rows * Stride, Allocator.Persistent);
            }
            else
            {
                for (int i = 0; i < m_Results.Length; i++)
                    m_Results[i] = 0;
            }

            NativeParallelHashMap<Entity, int> rowByDistrict = new NativeParallelHashMap<Entity, int>(rows, Allocator.TempJob);
            for (int i = 0; i < m_Districts.Length; i++)
                rowByDistrict.TryAdd(m_Districts[i], i + 1);

            bool hasConfig = !m_ConfigQuery.IsEmptyIgnoreFilter;
            DistrictJob job = new DistrictJob
            {
                m_Households = SystemAPI.GetComponentLookup<Household>(true),
                m_PropertyRenters = SystemAPI.GetComponentLookup<PropertyRenter>(true),
                m_CurrentDistricts = SystemAPI.GetComponentLookup<CurrentDistrict>(true),
                m_MovingAways = SystemAPI.GetComponentLookup<MovingAway>(true),
                m_HealthProblems = SystemAPI.GetComponentLookup<HealthProblem>(true),
                m_Workers = SystemAPI.GetComponentLookup<Worker>(true),
                m_Students = SystemAPI.GetComponentLookup<Student>(true),
                m_RowByDistrict = rowByDistrict,
                m_LeisureConfig = hasConfig ? m_ConfigQuery.GetSingleton<LeisureConfigData>() : default,
                m_HasLeisureConfig = hasConfig,
                m_Results = m_Results,
            };
            Dependency = job.Schedule(m_CitizenQuery, Dependency);
            Dependency.Complete();
            rowByDistrict.Dispose();
        }
    }
}
