'use strict';

const request = require('supertest');

const app = require('../../src/server');
const layersRepo = require('../../src/db/repositories/layersRepo');
const projectsRepo = require('../../src/db/repositories/projectsRepo');
const sequencesRepo = require('../../src/db/repositories/sequencesRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const createProjectViaApi = async (ownerId) => {
    const created = await request(app)
        .post('/api/projects')
        .set('Authorization', authHeaderFor(ownerId))
        .send({ title: 'Build a drone' });
    expect(created.status).toBe(201);

    const graph = await request(app)
        .get(`/api/projects/${created.body.data.id}`)
        .set('Authorization', authHeaderFor(ownerId));

    return graph.body.data;
};

describe('the built-in Frontier sequence', () => {
    test('POST /api/projects makes one Frontier in the first layer', async () => {
        const ownerId = await createTestUser(getConn());

        const graph = await createProjectViaApi(ownerId);

        expect(graph.layers).toHaveLength(1);
        expect(graph.sequences).toHaveLength(1);
        expect(graph.sequences[0]).toMatchObject({
            title: 'Frontier',
            isFrontier: true,
            layerId: graph.layers[0].id,
            position: 0,
        });
    });

    test('DELETE /api/sequences/:id answers 409 for the Frontier and leaves it', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const graph = await createProjectViaApi(ownerId);
        const frontier = graph.sequences[0];

        const response = await request(app)
            .delete(`/api/sequences/${frontier.id}`)
            .set('Authorization', authHeaderFor(ownerId));

        expect(response.status).toBe(409);
        expect(await sequencesRepo.findById(conn, frontier.id)).not.toBeNull();
    });

    test('DELETE /api/layers/:id answers 409 for the Frontier layer and deletes nothing', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const graph = await createProjectViaApi(ownerId);
        const layerId = graph.layers[0].id;
        const other = await sequencesRepo.create(conn, { layerId, title: 'Other' });

        const response = await request(app)
            .delete(`/api/layers/${layerId}`)
            .set('Authorization', authHeaderFor(ownerId));

        expect(response.status).toBe(409);
        expect(await layersRepo.findById(conn, layerId)).not.toBeNull();
        expect(await sequencesRepo.findById(conn, other.id)).not.toBeNull();
        expect(await sequencesRepo.findById(conn, graph.sequences[0].id)).not.toBeNull();
    });

    test('other sequences and layers still delete', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const project = await projectsRepo.create(conn, { ownerId, title: 'Plain' });
        const layer = await layersRepo.create(conn, { projectId: project.id });
        const sequence = await sequencesRepo.create(conn, { layerId: layer.id, title: 'Plain' });
        const auth = authHeaderFor(ownerId);

        const seqResponse = await request(app).delete(`/api/sequences/${sequence.id}`).set('Authorization', auth);
        const layerResponse = await request(app).delete(`/api/layers/${layer.id}`).set('Authorization', auth);

        expect(seqResponse.status).toBe(200);
        expect(layerResponse.status).toBe(200);
        expect(await layersRepo.findById(conn, layer.id)).toBeNull();
    });

    test('a Frontier moved to another layer frees its old layer for deletion', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const graph = await createProjectViaApi(ownerId);
        const auth = authHeaderFor(ownerId);
        const second = await layersRepo.create(conn, { projectId: graph.project.id });
        await request(app)
            .put(`/api/sequences/${graph.sequences[0].id}/move`)
            .set('Authorization', auth)
            .send({ layerId: second.id, position: 0 });

        const freed = await request(app).delete(`/api/layers/${graph.layers[0].id}`).set('Authorization', auth);
        const blocked = await request(app).delete(`/api/layers/${second.id}`).set('Authorization', auth);

        expect(freed.status).toBe(200);
        expect(blocked.status).toBe(409);
    });
});
