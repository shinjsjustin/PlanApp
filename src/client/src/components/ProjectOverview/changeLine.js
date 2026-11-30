import { changeSentence } from '../../lib/projectTabs';

const ACTORS = { justin: 'You', bourne: 'Bourne' };

/**
 * One Recent Changes line. Free-text changes come back from changeSentence
 * as the bare text, so the actor is put in front to show who did it.
 */
export const changeLine = (change) => {
    const sentence = changeSentence(change);

    if (sentence !== change.text) return sentence;

    return `${ACTORS[change.actor] ?? change.actor}: ${sentence}`;
};
