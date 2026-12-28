const types = [
  {
    id: '1',
    name: 'Sample lane closure',
    description: 'Accessibility fixture',
  },
]
const impacts = [
  {
    id: '1',
    description: 'Sample maintenance',
    start: '2026-12-01T09:00:00',
    end: '2026-12-01T12:00:00',
    startMile: 1,
    endMile: 2,
    impactTypes: types,
    segmentIds: ['101'],
  },
]
const segment = {
  type: 'FeatureCollection',
  features: [
    {
      id: '101',
      type: 'Feature',
      properties: {
        Id: '101',
        UdotRouteNumber: '001',
        Name: 'Sample segment',
        Direction: 'NB',
        StartMilePoint: 1,
        EndMilePoint: 2,
        Region: 'Region 2',
        County: 'Test County',
        City: 'Test City',
        FunctionalType: 'Arterial',
        AccessCategory: 'Urban',
        SpeedLimit: 40,
        RouteEntities: [],
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [-111.88, 40.757],
          [-111.88, 40.759],
        ],
      },
    },
  ],
}
const responses = {
  city: [{ id: 1, name: 'Test City' }],
  county: [{ id: 1, name: 'Test County' }],
  region: [{ id: 2, name: 'Region 2' }],
  functionaltype: [{ id: 1, name: 'Arterial' }],
  accesscategory: [{ id: 1, name: 'Urban' }],
  impacttype: types,
  impact: impacts,
  'segment/allsegments': segment,
  'segment/101': segment,
  'entity/getentitieswithinrange': [],
}

export async function addSpeedFixtures(page, origin) {
  await page.route(origin + '/api/get-env', async (route) => {
    const actual = await route.fetch()
    const settings = await actual.json()
    if (settings.SPEED_URL)
      throw Error('Live speed configuration unexpectedly found')
    await route.fulfill({ json: { ...settings, SPEED_URL: '/wcag-fixture' } })
  })
  await page.route(origin + '/wcag-fixture/**', async (route) => {
    const key = new URL(route.request().url()).pathname
      .split('/api/v1/')
      .pop()
      .toLowerCase()
    if (!responses[key]) console.log('No local fixture for', key.slice(0, 60))
    await route.fulfill({
      json: responses[key] ?? [],
      status: responses[key] ? 200 : 404,
    })
  })
}
