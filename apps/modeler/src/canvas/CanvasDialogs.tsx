/**
 * The dialogs and panels of the diagrams. Each one opens itself from the UI
 * store; the canvas only has to mount them.
 */
import type { ComponentProps } from 'react';
import UseCaseSpecModal from '../features/diagram/components/modals/UseCaseSpecModal';
import ActorPropsModal from '../features/diagram/components/modals/ActorPropsModal';
import ExtendEdgePropsModal from '../features/diagram/components/modals/ExtendEdgePropsModal';
import ControlFlowPropsModal from '../features/diagram/components/modals/ControlFlowPropsModal';
import StateMachineModals from '../features/diagram/components/modals/StateMachineModals';
import DeploymentModals from '../features/diagram/components/modals/DeploymentModals';
import ObjectModals from '../features/diagram/components/modals/ObjectModals';
import DomainEntityPropsModal from '../features/diagram/components/modals/DomainEntityPropsModal';
import ErEntityPropsModal from '../features/diagram/components/modals/ErEntityPropsModal';
import ErRelationshipPropsModal from '../features/diagram/components/modals/ErRelationshipPropsModal';
import ErParticipationPropsModal from '../features/diagram/components/modals/ErParticipationPropsModal';
import ArchitecturePropsModal from '../features/diagram/components/modals/ArchitecturePropsModal';
import ArchScenarioPanel from '../features/diagram/components/architecture/ArchScenarioPanel';
import ArchStepPrompt from '../features/diagram/components/architecture/ArchStepPrompt';
import ArchitectureDeleteConfirm from '../features/diagram/components/modals/ArchitectureDeleteConfirm';
import ArchitectureJoinConfirm from '../features/diagram/components/modals/ArchitectureJoinConfirm';
import ErSpecializationPropsModal from '../features/diagram/components/modals/ErSpecializationPropsModal';
import DomainAssociationPropsModal from '../features/diagram/components/modals/DomainAssociationPropsModal';
import FragmentPropertiesModal from '../features/diagram/components/modals/FragmentPropertiesModal';
import MessagePropertiesModal from '../features/diagram/components/modals/MessagePropertiesModal';
import StateInvariantPropertiesModal from '../features/diagram/components/modals/StateInvariantPropertiesModal';
import InteractionUsePropertiesModal from '../features/diagram/components/modals/InteractionUsePropertiesModal';
import GatePropertiesModal from '../features/diagram/components/modals/GatePropertiesModal';
import GeneralOrderingPropertiesModal from '../features/diagram/components/modals/GeneralOrderingPropertiesModal';
import TimeConstraintPropertiesModal from '../features/diagram/components/modals/TimeConstraintPropertiesModal';
import CoregionPropertiesModal from '../features/diagram/components/modals/CoregionPropertiesModal';
import LifelinePropertiesModal from '../features/diagram/components/modals/LifelinePropertiesModal';
import ContinuationPropertiesModal from '../features/diagram/components/modals/ContinuationPropertiesModal';
import SelfMessageWarningModal from '../features/diagram/components/modals/SelfMessageWarningModal';
import ActivityActionPropsModal from '../features/diagram/components/modals/ActivityActionPropsModal';
import ActivityPartitionPropsModal from '../features/diagram/components/modals/ActivityPartitionPropsModal';
import ActivityPropertiesModal from '../features/diagram/components/modals/ActivityPropertiesModal';
import ActivityObjectNodePropsModal from '../features/diagram/components/modals/ActivityObjectNodePropsModal';
import ActivityPinPropsModal from '../features/diagram/components/modals/ActivityPinPropsModal';
import ActivityStructuredNodePropsModal from '../features/diagram/components/modals/ActivityStructuredNodePropsModal';

export default function CanvasDialogs({ locateLine }: { locateLine: ComponentProps<typeof ArchStepPrompt>['locate'] }) {
  return (
    <>
      <UseCaseSpecModal />
      <ActorPropsModal />
      <ExtendEdgePropsModal />
      <ControlFlowPropsModal />
      <StateMachineModals />
      <DeploymentModals />
      <ObjectModals />
      <DomainEntityPropsModal />
      <ErEntityPropsModal />
      <ErRelationshipPropsModal />
      <ErParticipationPropsModal />
      <ArchitecturePropsModal />
      <ArchScenarioPanel />
      <ArchStepPrompt locate={locateLine} />
      <ArchitectureDeleteConfirm />
      <ArchitectureJoinConfirm />
      <ErSpecializationPropsModal />
      <DomainAssociationPropsModal />
      <FragmentPropertiesModal />
      <MessagePropertiesModal />
      <StateInvariantPropertiesModal />
      <InteractionUsePropertiesModal />
      <GatePropertiesModal />
      <GeneralOrderingPropertiesModal />
      <TimeConstraintPropertiesModal />
      <CoregionPropertiesModal />
      <LifelinePropertiesModal />
      <ContinuationPropertiesModal />
      <SelfMessageWarningModal />
      <ActivityActionPropsModal />
      <ActivityPartitionPropsModal />
      <ActivityPropertiesModal />
      <ActivityObjectNodePropsModal />
      <ActivityPinPropsModal />
      <ActivityStructuredNodePropsModal />
    </>
  );
}
