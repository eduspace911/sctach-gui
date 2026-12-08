import PropTypes from 'prop-types';
import React from 'react';
import bindAll from 'lodash.bindall';

import {connect} from 'react-redux';
import {compose} from 'redux';
import {injectIntl} from 'react-intl';

import VM from 'openblock-vm';

import {setStageSize} from '../reducers/stage-size';
import {STAGE_SIZE_MODES, STAGE_DISPLAY_SIZES} from '../lib/layout-constants';
import {openUploadProgress} from '../reducers/modals';
import {showAlertWithTimeout} from '../reducers/alerts';

import HardwareHeaderComponent from '../components/hardware-header/hardware-header.jsx';
import Simulator from '../components/simulator/simulator.jsx';
import {serialBaudrate} from '../lib/arduino-readable-code';

class HardwareHeader extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            compiling: false,
            simulating: false,
            simulatedCode: ''
        };
        bindAll(this, [
            'handleCompile',
            'handleUpload',
            'handleSimulate',
            'handleCloseSimulator'
        ]);
    }

    handleCompile () {
        if (!this.props.vm.getPeripheralIsConnected(this.props.deviceId)) {
            this.props.onNoPeripheralIsConnected();
            return;
        }

        const blocklyBlockCanvas = document.querySelector('.blocklyWorkspace .blocklyBlockCanvas');
        if (!blocklyBlockCanvas || blocklyBlockCanvas.childNodes.length === 0) {
            this.props.onWorkspaceIsEmpty();
            return;
        }

        this.setState({compiling: true});
        this.props.vm.compileToPeripheral(this.props.deviceId, this.props.codeEditorValue)
            .then(() => this.setState({compiling: false}))
            .catch(() => {
                this.setState({compiling: false});
                this.props.onCompilationError();
            });
    }

    handleUpload () {
        if (this.props.vm.getPeripheralIsConnected(this.props.deviceId)) {
            const blocklyBlockCanvas = document.querySelector('.blocklyWorkspace .blocklyBlockCanvas');
            if (!blocklyBlockCanvas || blocklyBlockCanvas.childNodes.length === 0) {
                this.props.onWorkspaceIsEmpty();
            } else {
                // The code panel's program is uploaded as it is; the terminal opens at its baud rate.
                const upload = {
                    code: this.props.codeEditorValue,
                    baudrate: this.props.deviceType === 'arduino' ? serialBaudrate(this.props.codeEditorValue) : null
                };
                this.props.vm.emit('PERIPHERAL_UPLOAD_STARTED', {
                    baudrate: upload.baudrate
                });
                this.props.vm.uploadToPeripheral(this.props.deviceId, upload.code);
                this.props.onOpenUploadProgress();
            }
        } else {
            this.props.onNoPeripheralIsConnected();
        }
    }

    // Puzzle Code Simulator: run the program on a virtual Arduino Uno, no board needed.
    handleSimulate () {
        const blocklyBlockCanvas = document.querySelector('.blocklyWorkspace .blocklyBlockCanvas');
        if (!blocklyBlockCanvas || blocklyBlockCanvas.childNodes.length === 0 || !this.props.codeEditorValue) {
            this.props.onWorkspaceIsEmpty();
            return;
        }
        this.setState({simulating: true, simulatedCode: this.props.codeEditorValue});
    }

    handleCloseSimulator () {
        this.setState({simulating: false});
    }

    render () {
        const {
            ...props
        } = this.props;
        return (
            <React.Fragment>
                <HardwareHeaderComponent
                    canCompile={this.props.deviceType === 'arduino'}
                    canSimulate={this.props.deviceType === 'arduino'}
                    compiling={this.state.compiling}
                    onCompile={this.handleCompile}
                    onSimulate={this.handleSimulate}
                    onUpload={this.handleUpload}
                    {...props}
                />
                {this.state.simulating ? (
                    <Simulator
                        code={this.state.simulatedCode}
                        deviceId={this.props.deviceId}
                        deviceName={this.props.deviceName}
                        deviceType={this.props.deviceType}
                        onClose={this.handleCloseSimulator}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

HardwareHeader.propTypes = {
    codeEditorValue: PropTypes.string,
    deviceId: PropTypes.string,
    deviceName: PropTypes.string,
    deviceType: PropTypes.string,
    onCompilationError: PropTypes.func.isRequired,
    onNoPeripheralIsConnected: PropTypes.func.isRequired,
    onOpenUploadProgress: PropTypes.func,
    onWorkspaceIsEmpty: PropTypes.func.isRequired,
    peripheralName: PropTypes.string,
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    vm: PropTypes.instanceOf(VM).isRequired
};

const mapStateToProps = state => ({
    codeEditorValue: state.scratchGui.code.codeEditorValue,
    deviceId: state.scratchGui.device.deviceId,
    deviceName: state.scratchGui.device.deviceName,
    deviceType: state.scratchGui.device.deviceType,
    peripheralName: state.scratchGui.connectionModal.peripheralName
});

const mapDispatchToProps = dispatch => ({
    onNoPeripheralIsConnected: () => showAlertWithTimeout(dispatch, 'connectAPeripheralFirst'),
    onCompilationError: () => showAlertWithTimeout(dispatch, 'uploadError'),
    onSetStageLarge: () => dispatch(setStageSize(STAGE_SIZE_MODES.large)),
    onSetStageSmall: () => dispatch(setStageSize(STAGE_SIZE_MODES.small)),
    onSetStageHide: () => dispatch(setStageSize(STAGE_SIZE_MODES.hide)),
    onOpenUploadProgress: () => dispatch(openUploadProgress()),
    onWorkspaceIsEmpty: () => showAlertWithTimeout(dispatch, 'workspaceIsEmpty')
});

export default compose(
    injectIntl,
    connect(
        mapStateToProps,
        mapDispatchToProps
    )
)(HardwareHeader);
