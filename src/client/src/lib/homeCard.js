// What a Home project card shows beyond its title: the project's Frontier to-dos
// (already in display order from the server, so kept as is and uncapped) and the
// sequences dated today, split by owner.
export const homeCardModel = (project, today) => {
    const dated = (project.datedSequences ?? []).filter((sequence) => sequence.date === today);

    return {
        frontier: project.frontier?.todos ?? [],
        justin: dated.filter((sequence) => sequence.owner === 'justin'),
        bourne: dated.filter((sequence) => sequence.owner === 'bourne'),
    };
};
