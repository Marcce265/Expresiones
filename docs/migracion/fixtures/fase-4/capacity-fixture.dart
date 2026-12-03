// ignore_for_file: avoid_relative_lib_imports

import 'dart:convert';
import 'dart:io';

import '../../../../lib/models/production_capacity.dart';
import '../../../../lib/services/production_capacity_service.dart';

const _now = '2026-12-01T15:00:00Z';

Map<String, Object?> _request(
  String name,
  String snapshot,
  int requiredPoints,
  int minimumLeadDays, {
  String? desiredDate,
  String now = _now,
}) => {
  'name': name,
  'snapshot': snapshot,
  'requiredPoints': requiredPoints,
  'minimumLeadDays': minimumLeadDays,
  'now': now,
  if (desiredDate != null) 'desiredDate': desiredDate,
};

Map<String, Object?> _planFields(ProductionPlan plan) => {
  'status': plan.status.name,
  'requiredPoints': plan.requiredPoints,
  'scheduledPoints': plan.scheduledPoints,
  'unscheduledPoints': plan.unscheduledPoints,
  'notBefore': dateKey(plan.notBefore),
  'completionDate': plan.completionDate == null
      ? null
      : dateKey(plan.completionDate!),
  'requestedDate': plan.requestedDate == null
      ? null
      : dateKey(plan.requestedDate!),
  'allocations': [
    for (final allocation in plan.allocations)
      {
        'date': dateKey(allocation.date),
        'points': allocation.points,
        'capacityBeforeAllocation': allocation.capacityBeforeAllocation,
      },
  ],
  'message': plan.message,
  'isAvailable': plan.isAvailable,
};

Map<String, Object?> _dayFields(
  ProductionCapacitySnapshot snapshot,
  DateTime date,
) => {
  'weekday': date.weekday,
  'capacity': snapshot.capacityFor(date),
  'reserved': snapshot.reservedFor(date),
  'available': snapshot.availableFor(date),
  'pickup': snapshot.isDeliveryDay('pickup', date),
  'shalom': snapshot.isDeliveryDay('shalom', date),
  'pickupTimeSlots': snapshot.pickupSlotsForDate(date),
};

void main() {
  final scriptDirectory = File.fromUri(Platform.script).parent;
  final baseline = jsonDecode(
    File('${scriptDirectory.parent.path}/production-capacity.json')
        .readAsStringSync(),
  ) as Map<String, dynamic>;
  final inputs = <String, Map<String, dynamic>>{
    'baseline': baseline,
    'fallback': const {},
    'closed': const {
      'horizonDays': 1,
      'weeklyCapacityPoints': {'2': 6},
      'overridesByDate': {
        '2026-12-01': {'capacityPoints': 25, 'isClosed': true},
      },
    },
    'reserved': const {
      'horizonDays': 2,
      'weeklyCapacityPoints': {'2': 4, '3': 2},
      'reservedPointsByDate': {'2026-12-01': 4, '2026-12-02': 9},
    },
    'normalization': const {
      'horizonDays': -4,
      'timezone': ' ',
      'updatedAt': 'invalid',
      'weeklyCapacityPoints': {'1': '13', '2': 4.7, '3': -1, '8': 30, 'x': 1},
      'deliveryWeekdays': {
        'pickup': [6, 1, 1, '3', -1, 'x'],
        'shalom': [],
      },
      'pickupTimeSlots': [
        ' 18:00 - 19:00 ',
        '09:00-10:00',
        '09:00-10:00',
        '8:00-09:00',
        '24:00-25:00',
        '05:66-08:00',
        '06:15-08:81',
        '07:00-07:00',
      ],
      'pickupTimeSlotsByWeekday': {
        '2': ['15:00 - 16:00', '11:00-12:00', '11:00-12:00', 'incorrecto'],
        '3': ['11:00-10:00'],
        '4': null,
        '8': ['10:00-11:00'],
      },
      'reservedPointsByDate': {'2026-12-02': '3', '2026-12-03': -1, 'x': 8},
      'overridesByDate': {
        '2026-12-01': {'isClosed': true, 'reason': ' Cierre de prueba '},
        '2026-12-02': {'capacityPoints': 5, 'isClosed': false},
        '2026-12-03': {'reason': ' '},
        '2026-12-04': 'incompatible',
        'x': {'isClosed': true},
      },
    },
  };
  final snapshots = {
    for (final entry in inputs.entries)
      entry.key: ProductionCapacitySnapshot.fromMap(entry.value),
  };
  final requests = [
    _request('allocatesAcrossDays', 'baseline', 39, 0),
    _request('closureAndOverride', 'baseline', 12, 3),
    _request('notEnoughByDate', 'baseline', 30, 0, desiredDate: '2026-12-02'),
    _request('beforeLeadTime', 'baseline', 1, 2, desiredDate: '2026-12-02'),
    _request('outsideWindow', 'baseline', 1, 0, desiredDate: '2027-01-16'),
    _request('endsAtWindow', 'baseline', 1, 45, desiredDate: '2027-01-15'),
    _request(
      'desiredAfterCompletion',
      'baseline',
      1,
      0,
      desiredDate: '2026-12-03',
    ),
    _request('negativeValues', 'baseline', -12, -1),
    _request('zeroPointsStillNeedsOpenDay', 'closed', 0, 0),
    _request('zeroPointsWithReservations', 'reserved', 0, 0),
    _request('zeroPointsNoOpenDay', 'closed', 0, 0, desiredDate: '2026-12-02'),
    _request('noCapacityInWindow', 'reserved', 1, 0),
    _request('zeroPointsAfterHorizon', 'baseline', 0, 46),
    _request('positivePointsAfterHorizon', 'baseline', 1, 46),
    _request(
      'stillPreviousDayInLima',
      'fallback',
      1,
      1,
      now: '2026-12-01T04:59:00Z',
    ),
    _request('crossesLeapDay', 'fallback', 50, 1, now: '2028-02-28T15:00:00Z'),
  ];

  final result = {
    'snapshots': [
      for (final entry in snapshots.entries)
        {
          'name': entry.key,
          'input': inputs[entry.key],
          'normalized': {
            'pickupTimeSlotsByWeekday': <String, Object?>{},
            'updatedAt': null,
            ...entry.value.toMap(),
          },
          'days': {
            for (final date in [
              '2026-11-30',
              '2026-12-01',
              '2026-12-02',
              '2026-12-03',
              '2026-12-04',
              '2026-12-05',
              '2026-12-06',
              '2026-12-08',
            ])
              date: _dayFields(entry.value, DateTime.parse(date)),
          },
        },
    ],
    'plans': [
      for (final request in requests)
        {
          'input': request,
          'expected': _planFields(
            _runPlan(snapshots[request['snapshot']]!, request),
          ),
        },
    ],
    'clocks': [
      for (final instant in [
        '2026-12-01T04:59:59Z',
        '2026-12-01T05:00:00Z',
        '2026-12-01T05:01:00Z',
        '2026-12-01T15:17:56Z',
        '2027-01-01T00:00:00Z',
        '2028-03-01T04:30:00Z',
        '2028-03-01T05:00:00Z',
      ])
        {
          'instant': instant,
          'expected': _clockFields(limaClockTime(DateTime.parse(instant))),
        },
    ],
  };
  stdout.writeln(const JsonEncoder.withIndent('  ').convert(result));
}

ProductionPlan _runPlan(
  ProductionCapacitySnapshot snapshot,
  Map<String, Object?> input,
) {
  final service = ProductionCapacityService(snapshot);
  final now = limaClockTime(DateTime.parse(input['now'] as String));
  final points = input['requiredPoints'] as int;
  final leadDays = input['minimumLeadDays'] as int;
  final desired = input['desiredDate'] as String?;
  return desired == null
      ? service.earliestPlan(
          requiredPoints: points,
          minimumLeadDays: leadDays,
          now: now,
        )
      : service.planByDate(
          requiredPoints: points,
          minimumLeadDays: leadDays,
          now: now,
          desiredDate: DateTime.parse(desired),
        );
}

Map<String, Object?> _clockFields(DateTime clock) => {
  'date': dateKey(clock),
  'minuteOfDay': clock.hour * 60 + clock.minute,
};
