import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { isValidPoint, WaypointService } from './waypoint.service';
import { storage } from '../services/local-storage.service';

const point = { id: 1, lat: 38.9, lon: -77, created: 1700000000000, name: 'Home' };

test('a normal waypoint is valid', () => {
    assert.equal(isValidPoint(point), true);
});

test('zero coordinates are valid', () => {
    // Null Island and anywhere on the equator or prime meridian.
    assert.equal(isValidPoint({ ...point, lat: 0, lon: 0 }), true);
    assert.equal(isValidPoint({ ...point, created: 0 }), true);
});

test('broken waypoints are rejected', () => {
    assert.equal(isValidPoint(null), false);
    assert.equal(isValidPoint({ ...point, lat: '1' }), false);
    assert.equal(isValidPoint({ ...point, lon: NaN }), false);
    assert.equal(isValidPoint({ ...point, name: 5 }), false);
});

function seed(points: unknown) {
    storage.setItem('preferenceVersion', JSON.stringify([1, 1]));
    storage.setItem('points', JSON.stringify([1, points]));
}

function saved() {
    return JSON.parse(storage.getItem('points')!)[1];
}

beforeEach(() => storage.clear());
afterEach(() => storage.clear());

test('waypoints are saved and read back', () => {
    seed([]);
    const first = new WaypointService();
    const added = first.newPoint();
    first.updatePoint({ ...added, name: 'Camp', lat: 45, lon: -93 });

    const second = new WaypointService();
    assert.equal(second.getPoints().length, 1);
    assert.equal(second.getPoint(added.id)?.name, 'Camp');
    assert.equal(second.getPoint(added.id)?.lat, 45);
});

test('new waypoints get ids after the highest saved one', () => {
    seed([{ ...point, id: 7 }, { ...point, id: 3 }]);
    const service = new WaypointService();
    assert.equal(service.newPoint().id, 8);
});

test('deleting removes only that waypoint', () => {
    seed([{ ...point, id: 1 }, { ...point, id: 2 }]);
    const service = new WaypointService();
    service.deletePoint(1);
    service.deletePoint(99);
    assert.deepEqual(
        saved().map((p: { id: number }) => p.id),
        [2]
    );
});

test('a damaged waypoint does not erase the others', () => {
    // Previously one bad entry made the whole list load as empty, and the
    // next save wrote that empty list over every saved waypoint.
    seed([point, { id: 2, name: 'Broken' }, null, { ...point, id: 3 }]);
    const service = new WaypointService();
    assert.equal(service.getPoints().length, 2);
    service.newPoint();
    assert.deepEqual(
        saved().map((p: { id: number }) => p.id),
        [1, 3, 4]
    );
});

test('unreadable saved data starts an empty list', () => {
    seed({ not: 'a list' });
    assert.equal(new WaypointService().getPoints().length, 0);
});
