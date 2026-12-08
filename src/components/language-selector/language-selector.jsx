import PropTypes from 'prop-types';
import React from 'react';

import openblockLocales from 'openblock-l10n';
import {puzzleCodeLocaleNames} from '../../lib/venago-locales';

// Puzzle Code: openblock-l10n languages, then the Indian languages.
const locales = Object.assign({}, openblockLocales);
Object.keys(puzzleCodeLocaleNames).forEach(code => {
    locales[code] = {name: puzzleCodeLocaleNames[code]};
});
import styles from './language-selector.css';

// supported languages to exclude from the menu, but allow as a URL option
const ignore = [];

const LanguageSelector = ({currentLocale, label, onChange}) => (
    <select
        aria-label={label}
        className={styles.languageSelect}
        value={currentLocale}
        onChange={onChange}
    >
        {
            Object.keys(locales)
                .filter(l => !ignore.includes(l))
                .map(locale => (
                    <option
                        key={locale}
                        value={locale}
                    >
                        {locales[locale].name}
                    </option>
                ))
        }
    </select>
);

LanguageSelector.propTypes = {
    currentLocale: PropTypes.string,
    label: PropTypes.string,
    onChange: PropTypes.func
};

export default LanguageSelector;
